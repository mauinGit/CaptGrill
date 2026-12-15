import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';
import { calcFinalTotal } from '@/lib/logic/cart';
import {
  buildOrder,
  needsOfSavedTransaction,
  detailCreateData,
  applyStockDelta,
  describeItems,
  OrderError,
} from '@/lib/server/order';

export const dynamic = 'force-dynamic';

const PAYMENT_METHODS = ['Cash', 'QRIS', 'Grab', 'GoFood'];

const includeFull = {
  user: { select: { name: true } },
  details: {
    include: {
      menu: { select: { name: true, price: true } },
      extras: { select: { extraId: true, name: true, price: true, quantity: true } },
    },
  },
};

function requireAdmin(request) {
  return request.headers.get('x-user-role') === 'ADMIN';
}

function summarizeSaved(t) {
  return t.details
    .map((d) => {
      const extra = d.extras.length
        ? ` (+ ${d.extras.map((e) => (e.quantity > 1 ? `${e.name} x${e.quantity}` : e.name)).join(', ')})`
        : '';
      return `${d.menu?.name || 'Item'}${extra} x${d.quantity}`;
    })
    .join(', ');
}

// UBAH PESANAN (admin): ganti item/jumlah/extra, diskon, catatan, metode bayar.
// Stok: bahan pesanan lama dikembalikan, bahan pesanan baru dipotong (dalam satu transaksi).
export async function PUT(request, { params }) {
  try {
    if (!requireAdmin(request)) return apiError('Hanya admin yang bisa mengubah pesanan', 403);

    const { id } = await params;
    const transactionId = parseInt(id);
    const body = await request.json();
    const userId = parseInt(request.headers.get('x-user-id'));

    const existing = await prisma.transaction.findUnique({ where: { id: transactionId }, include: includeFull });
    if (!existing) return apiError('Pesanan tidak ditemukan', 404);
    if (existing.status === 'CANCELLED') return apiError('Pesanan yang sudah dibatalkan tidak bisa diubah', 400);

    const order = await buildOrder(prisma, body.items);
    const { totalPrice, itemDetails, needs: newNeeds, ingredientById } = order;

    // Stok yang tersedia untuk pesanan baru = stok sekarang + bahan pesanan lama (akan dikembalikan)
    const oldNeeds = await needsOfSavedTransaction(prisma, transactionId);
    const shortage = [...newNeeds].filter(([ingId, need]) => {
      const current = Number(ingredientById.get(ingId)?.stock ?? 0);
      return current + (oldNeeds.get(ingId) || 0) + 1e-9 < need;
    });
    if (shortage.length > 0) {
      const names = shortage.map(([ingId]) => ingredientById.get(ingId)?.name || `Bahan #${ingId}`);
      return apiError(`Stok tidak cukup: ${names.join(', ')}. Perubahan dibatalkan.`, 400);
    }

    const discountAmount = Math.min(Math.max(0, parseInt(body.discount) || 0), totalPrice);
    const finalPrice = calcFinalTotal(totalPrice, discountAmount);
    const discountNote = typeof body.discountNote === 'string' ? body.discountNote.trim().slice(0, 255) : '';
    if (discountAmount > 0 && !discountNote) {
      return apiError('Isi catatan diskon (contoh: makan karyawan, keluarga, promo)', 400);
    }
    const method = PAYMENT_METHODS.includes(body.paymentMethod) ? body.paymentMethod : existing.paymentMethod || 'Cash';
    // Uang dibayar: non-cash selalu pas; cash tetap pakai uang yang dulu diterima kalau masih cukup
    const amountPaid = finalPrice === 0 ? 0 : method === 'Cash' ? Math.max(existing.amountPaid || 0, finalPrice) : finalPrice;

    // Selisih stok: positif = dipotong lagi, negatif = dikembalikan
    const delta = new Map();
    for (const [ingId, amount] of newNeeds) delta.set(ingId, amount);
    for (const [ingId, amount] of oldNeeds) delta.set(ingId, (delta.get(ingId) || 0) - amount);

    const before = `${summarizeSaved(existing)} | total Rp${existing.finalPrice}${existing.discount ? ` (diskon Rp${existing.discount})` : ''} | ${existing.paymentMethod}`;
    const after = `${describeItems(itemDetails)} | total Rp${finalPrice}${discountAmount ? ` (diskon Rp${discountAmount})` : ''} | ${method}`;

    const updated = await prisma.$transaction(
      async (tx) => {
        await tx.transactionDetail.deleteMany({ where: { transactionId } });
        const result = await tx.transaction.update({
          where: { id: transactionId },
          data: {
            totalPrice,
            discount: discountAmount,
            finalPrice,
            amountPaid,
            paymentMethod: method,
            discountNote: discountAmount > 0 ? discountNote : null,
            details: { create: detailCreateData(itemDetails) },
          },
          include: includeFull,
        });
        await applyStockDelta(tx, delta);
        await tx.log.create({
          data: {
            userId,
            action: 'UPDATE_TRANSACTION',
            detail: `Mengubah pesanan ${existing.orderNumber}. Sebelum: ${before}. Sesudah: ${after}`.slice(0, 2000),
          },
        });
        return result;
      },
      { timeout: 15000 }
    );

    return apiResponse(updated);
  } catch (error) {
    if (error instanceof OrderError) return apiError(error.message, error.status);
    console.error('Update transaction error:', error);
    return apiError('Gagal mengubah pesanan', 500);
  }
}

// BATALKAN PESANAN (admin): status jadi CANCELLED, stok bahan dikembalikan.
// Datanya tidak dihapus, hanya tidak dihitung lagi di pendapatan & laporan.
export async function PATCH(request, { params }) {
  try {
    if (!requireAdmin(request)) return apiError('Hanya admin yang bisa membatalkan pesanan', 403);

    const { id } = await params;
    const transactionId = parseInt(id);
    const body = await request.json().catch(() => ({}));
    const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 200) : '';
    if (!reason) return apiError('Tulis alasan pembatalan', 400);

    const existing = await prisma.transaction.findUnique({ where: { id: transactionId }, include: includeFull });
    if (!existing) return apiError('Pesanan tidak ditemukan', 404);
    if (existing.status === 'CANCELLED') return apiError('Pesanan ini sudah dibatalkan', 400);

    const oldNeeds = await needsOfSavedTransaction(prisma, transactionId);
    const restore = new Map([...oldNeeds].map(([ingId, amount]) => [ingId, -amount]));

    const updated = await prisma.$transaction(
      async (tx) => {
        const result = await tx.transaction.update({
          where: { id: transactionId },
          data: { status: 'CANCELLED' },
          include: includeFull,
        });
        await applyStockDelta(tx, restore);
        await tx.log.create({
          data: {
            userId: parseInt(request.headers.get('x-user-id')),
            action: 'CANCEL_TRANSACTION',
            detail: `Membatalkan pesanan ${existing.orderNumber} (${summarizeSaved(existing)}, total Rp${existing.finalPrice}). Alasan: ${reason}`.slice(0, 2000),
          },
        });
        return result;
      },
      { timeout: 15000 }
    );

    return apiResponse(updated);
  } catch (error) {
    console.error('Cancel transaction error:', error);
    return apiError('Gagal membatalkan pesanan', 500);
  }
}
