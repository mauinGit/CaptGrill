import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';
import { calcFinalTotal } from '@/lib/logic/cart';
import { aggregateIngredientNeeds, findInsufficient } from '@/lib/logic/extras';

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
            extras: { select: { name: true, price: true, quantity: true } },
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

    if (!items || items.length === 0) {
      return apiError('Item transaksi tidak boleh kosong', 400);
    }

    if (!userId) {
      return apiError('User tidak teridentifikasi', 401);
    }

    // Ambil semua menu & extra sekaligus
    const menuIds = [...new Set(items.map((i) => parseInt(i.menuId)))];
    const menus = await prisma.menu.findMany({
      where: { id: { in: menuIds } },
      include: {
        menuIngredients: { include: { ingredient: true } },
        extras: { select: { extraId: true } },
      },
    });

    const extraIds = [
      ...new Set(items.flatMap((i) => (i.extras || []).map((e) => parseInt(e.extraId))).filter(Boolean)),
    ];
    const extras = extraIds.length
      ? await prisma.extra.findMany({
          where: { id: { in: extraIds } },
          include: { ingredients: { include: { ingredient: true } } },
        })
      : [];

    // Hitung harga per item (menu + extra)
    let totalPrice = 0;
    const itemDetails = [];
    for (const item of items) {
      const menu = menus.find((m) => m.id === parseInt(item.menuId));
      if (!menu) {
        return apiError(`Menu dengan ID ${item.menuId} tidak ditemukan`, 404);
      }
      const quantity = parseInt(item.quantity);
      if (!(quantity > 0)) {
        return apiError(`Jumlah ${menu.name} tidak valid`, 400);
      }

      const allowed = new Set(menu.extras.map((e) => e.extraId));
      const chosen = [];
      for (const e of item.extras || []) {
        const extraQty = parseInt(e.quantity) || 0;
        if (extraQty <= 0) continue;
        const extra = extras.find((x) => x.id === parseInt(e.extraId));
        if (!extra || !allowed.has(extra.id)) {
          return apiError(`Extra tidak tersedia untuk ${menu.name}`, 400);
        }
        if (!extra.isAvailable) {
          return apiError(`Extra ${extra.name} sedang tidak tersedia`, 400);
        }
        chosen.push({ extra, quantity: extraQty });
      }

      const unitPrice = menu.price + chosen.reduce((s, c) => s + c.extra.price * c.quantity, 0);
      const subtotal = unitPrice * quantity;
      totalPrice += subtotal;
      itemDetails.push({ menu, quantity, subtotal, chosen });
    }

    // --- Validasi stok SEBELUM memproses (semua bahan menu + extra, atomik) ---
    const ingredientById = new Map();
    for (const d of itemDetails) {
      for (const mi of d.menu.menuIngredients) ingredientById.set(mi.ingredientId, mi.ingredient);
      for (const c of d.chosen) for (const ei of c.extra.ingredients) ingredientById.set(ei.ingredientId, ei.ingredient);
    }
    const needs = aggregateIngredientNeeds(
      itemDetails.map((d) => ({
        quantity: d.quantity,
        menuIngredients: d.menu.menuIngredients,
        extras: d.chosen.map((c) => ({ quantity: c.quantity, ingredients: c.extra.ingredients })),
      }))
    );
    const stock = new Map([...ingredientById].map(([id, ing]) => [id, Number(ing.stock)]));
    const insufficient = findInsufficient(needs, stock);
    if (insufficient.length > 0) {
      const names = insufficient.map((id) => ingredientById.get(id)?.name || `Bahan #${id}`);
      return apiError(`Stok tidak cukup: ${names.join(', ')}. Transaksi dibatalkan.`, 400);
    }
    // --- End validasi stok ---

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

    const needIds = [...needs.keys()];
    const needAmounts = needIds.map((id) => needs.get(id));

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
            details: {
              create: itemDetails.map((d) => ({
                menuId: d.menu.id,
                quantity: d.quantity,
                subtotal: d.subtotal,
                extras: {
                  create: d.chosen.map((c) => ({
                    extraId: c.extra.id,
                    name: c.extra.name,
                    price: c.extra.price,
                    quantity: c.quantity,
                  })),
                },
              })),
            },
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
                extras: { select: { name: true, price: true, quantity: true } },
              },
            },
            user: { select: { name: true } },
          },
        });

        // Potong stok semua bahan dalam satu query (sudah divalidasi cukup di atas)
        if (needIds.length > 0) {
          await tx.$executeRaw`
            UPDATE "ingredients" AS i
            SET "stock" = i."stock" - o.amount, "updatedAt" = NOW()
            FROM unnest(${needIds}::int[], ${needAmounts}::numeric[]) AS o(id, amount)
            WHERE i."id" = o.id
          `;
        }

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
    console.error('Create transaction error:', error);
    return apiError('Gagal membuat transaksi: ' + (error.message || ''), 500);
  }
}
