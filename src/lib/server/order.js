// Perhitungan pesanan di server: harga menu + extra dan kebutuhan bahan.
// Dipakai saat membuat transaksi baru dan saat admin mengubah/membatalkan pesanan.
import { aggregateIngredientNeeds } from '@/lib/logic/extras';

/** Kesalahan input yang aman ditampilkan ke pengguna (dengan kode HTTP). */
export class OrderError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Hitung pesanan dari daftar item.
 * items: [{ menuId, quantity, extras?: [{ extraId, quantity }] }]
 * Return: { totalPrice, itemDetails, needs: Map(ingredientId -> jumlah), ingredientById }
 * Lempar OrderError kalau menu/extra tidak valid.
 */
export async function buildOrder(db, items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new OrderError('Item transaksi tidak boleh kosong');
  }

  const menuIds = [...new Set(items.map((i) => parseInt(i.menuId)))];
  const menus = await db.menu.findMany({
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
    ? await db.extra.findMany({
        where: { id: { in: extraIds } },
        include: { ingredients: { include: { ingredient: true } } },
      })
    : [];

  let totalPrice = 0;
  const itemDetails = [];
  for (const item of items) {
    const menu = menus.find((m) => m.id === parseInt(item.menuId));
    if (!menu) throw new OrderError(`Menu dengan ID ${item.menuId} tidak ditemukan`, 404);

    const quantity = parseInt(item.quantity);
    if (!(quantity > 0)) throw new OrderError(`Jumlah ${menu.name} tidak valid`);

    const allowed = new Set(menu.extras.map((e) => e.extraId));
    const chosen = [];
    for (const e of item.extras || []) {
      const extraQty = parseInt(e.quantity) || 0;
      if (extraQty <= 0) continue;
      const extra = extras.find((x) => x.id === parseInt(e.extraId));
      if (!extra || !allowed.has(extra.id)) throw new OrderError(`Extra tidak tersedia untuk ${menu.name}`);
      if (!extra.isAvailable) throw new OrderError(`Extra ${extra.name} sedang tidak tersedia`);
      chosen.push({ extra, quantity: extraQty });
    }

    const unitPrice = menu.price + chosen.reduce((s, c) => s + c.extra.price * c.quantity, 0);
    const subtotal = unitPrice * quantity;
    totalPrice += subtotal;
    itemDetails.push({ menu, quantity, subtotal, chosen });
  }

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

  return { totalPrice, itemDetails, needs, ingredientById };
}

/**
 * Kebutuhan bahan dari pesanan yang SUDAH tersimpan (untuk dikembalikan ke stok saat diubah/dibatalkan).
 * Memakai komposisi menu & extra yang berlaku sekarang.
 */
export async function needsOfSavedTransaction(db, transactionId) {
  const details = await db.transactionDetail.findMany({
    where: { transactionId },
    include: {
      menu: { include: { menuIngredients: true } },
      extras: { include: { extra: { include: { ingredients: true } } } },
    },
  });
  return aggregateIngredientNeeds(
    details.map((d) => ({
      quantity: d.quantity,
      menuIngredients: d.menu?.menuIngredients || [],
      extras: d.extras
        .filter((e) => e.extra)
        .map((e) => ({ quantity: e.quantity, ingredients: e.extra.ingredients })),
    }))
  );
}

/** Data `details.create` Prisma dari hasil buildOrder (nama & harga extra disimpan sebagai snapshot). */
export function detailCreateData(itemDetails) {
  return itemDetails.map((d) => ({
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
  }));
}

/**
 * Ubah stok banyak bahan dalam satu query. delta positif = stok berkurang, negatif = stok bertambah.
 */
export async function applyStockDelta(tx, deltaMap) {
  const ids = [...deltaMap.keys()].filter((id) => Math.abs(deltaMap.get(id)) > 1e-9);
  if (ids.length === 0) return;
  const amounts = ids.map((id) => deltaMap.get(id));
  await tx.$executeRaw`
    UPDATE "ingredients" AS i
    SET "stock" = i."stock" - o.amount, "updatedAt" = NOW()
    FROM unnest(${ids}::int[], ${amounts}::numeric[]) AS o(id, amount)
    WHERE i."id" = o.id
  `;
}

/** Ringkasan isi pesanan untuk log: "Sloppy Burger (+ Telur) x1, Es Teh x2" */
export function describeItems(itemDetails) {
  return itemDetails
    .map((d) => {
      const extra = d.chosen.length
        ? ` (+ ${d.chosen.map((c) => (c.quantity > 1 ? `${c.extra.name} x${c.quantity}` : c.extra.name)).join(', ')})`
        : '';
      return `${d.menu.name}${extra} x${d.quantity}`;
    })
    .join(', ');
}
