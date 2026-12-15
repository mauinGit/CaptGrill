import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';
import { calcFinalTotal } from '@/lib/logic/cart';
import { findInsufficient } from '@/lib/logic/extras';
import { buildOrder, detailCreateData, applyStockDelta, OrderError } from '@/lib/server/order';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET transactions
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const date = searchParams.get('date');
    const userId = searchParams.get('userId');
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const where = {};

    if (date) {
      const start = new Date(date);
      start.setHours(0, 0, 0, 0);
      const end = new Date(date);
      end.setHours(23, 59, 59, 999);
      where.createdAt = { gte: start, lte: end };
    } else if (from && to) {
      const start = new Date(from);
      start.setHours(0, 0, 0, 0);
      const end = new Date(to);
      end.setHours(23, 59, 59, 999);
      where.createdAt = { gte: start, lte: end };
    }

    if (userId) {
      where.userId = parseInt(userId);
    }

    const transactions = await prisma.transaction.findMany({
      where,
      include: {
        user: { select: { name: true } },
        details: {
          include: {
            menu: { select: { name: true, price: true } },
            extras: { select: { extraId: true, name: true, price: true, quantity: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return apiResponse(transactions);
  } catch (error) {
    console.error('Get transactions error:', error);
    return apiError('Gagal mengambil data transaksi', 500);
  }
}

// CREATE transaction: harga + extra, validasi stok semua bahan, potong stok sekaligus.
// Body: { items: [{ menuId, quantity, extras?: [{ extraId, quantity }] }],
//         discount, discountNote?, amountPaid, paymentMethod }
export async function POST(request) {
  try {
    const body = await request.json();
    const { items, discount, amountPaid, paymentMethod } = body;
    const userId = request.headers.get('x-user-id');

    if (!userId) {
      return apiError('User tidak teridentifikasi', 401);
    }

    const order = await buildOrder(prisma, items);
    const { totalPrice, itemDetails, needs, ingredientById } = order;

    // --- Validasi stok SEBELUM memproses (semua bahan menu + extra, atomik) ---
    const stock = new Map([...ingredientById].map(([id, ing]) => [id, Number(ing.stock)]));
    const insufficient = findInsufficient(needs, stock);
    if (insufficient.length > 0) {
      const names = insufficient.map((id) => ingredientById.get(id)?.name || `Bahan #${id}`);
      return apiError(`Stok tidak cukup: ${names.join(', ')}. Transaksi dibatalkan.`, 400);
    }

    const discountAmount = Math.min(Math.max(0, parseInt(discount) || 0), totalPrice);
    const finalPrice = calcFinalTotal(totalPrice, discountAmount);
    const paid = finalPrice === 0 ? 0 : parseInt(amountPaid) || finalPrice;
    const method = paymentMethod || 'Cash';

    // Catatan diskon wajib diisi kalau ada diskon, supaya terbaca di laporan
    const discountNote = typeof body.discountNote === 'string' ? body.discountNote.trim().slice(0, 255) : '';
    if (discountAmount > 0 && !discountNote) {
      return apiError('Isi catatan diskon (contoh: makan karyawan, keluarga, promo)', 400);
    }

    // Date string for order number
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const dateStr = `${dd}${mm}${yyyy}`;

    const result = await prisma.$transaction(
      async (tx) => {
        const transaction = await tx.transaction.create({
          data: {
            orderNumber: `TEMP-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            userId: parseInt(userId),
            totalPrice,
            discount: discountAmount,
            finalPrice,
            amountPaid: paid,
            paymentMethod: method,
            status: 'COMPLETED',
            discountNote: discountAmount > 0 ? discountNote : null,
            details: { create: detailCreateData(itemDetails) },
          },
        });

        const orderNumber = `ORD${transaction.id}-${dateStr}`;
        const updated = await tx.transaction.update({
          where: { id: transaction.id },
          data: { orderNumber },
          include: {
            details: {
              include: {
                menu: { select: { name: true } },
                extras: { select: { extraId: true, name: true, price: true, quantity: true } },
              },
            },
            user: { select: { name: true } },
          },
        });

        // Potong stok semua bahan dalam satu query (sudah divalidasi cukup di atas)
        await applyStockDelta(tx, needs);

        await tx.log.create({
          data: {
            userId: parseInt(userId),
            action: 'CREATE_TRANSACTION',
            detail: discountAmount > 0
              ? `Transaksi ${orderNumber} - Total: Rp${finalPrice} (diskon Rp${discountAmount}: ${discountNote})`
              : `Transaksi ${orderNumber} - Total: Rp${finalPrice}`,
          },
        });

        return updated;
      },
      { timeout: 15000 }
    );

    return apiResponse(result, 201);
  } catch (error) {
    if (error instanceof OrderError) return apiError(error.message, error.status);
    console.error('Create transaction error:', error);
    return apiError('Gagal membuat transaksi: ' + (error.message || ''), 500);
  }
}
