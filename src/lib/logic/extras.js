/**
 * Extra menu (keju, telur, dll) di POS Kasir.
 * - Satu item keranjang = menu + kombinasi extra tertentu (Kebab + Keju 2x beda baris dengan Kebab biasa).
 * - Harga satuan item = harga menu + jumlah (harga extra x jumlah extra).
 * - Kebutuhan bahan = bahan menu x qty + bahan extra x jumlah extra x qty.
 */

/** Kunci unik kombinasi extra, urutan tidak berpengaruh. Contoh: "3:2|7:1" */
export function extraSignature(extras = []) {
  return extras
    .filter((e) => e.quantity > 0)
    .map((e) => `${e.extraId}:${e.quantity}`)
    .sort()
    .join('|');
}

/** Kunci baris keranjang: menu + kombinasi extra. */
export function cartLineKey(menuId, extras = []) {
  const sig = extraSignature(extras);
  return sig ? `${menuId}#${sig}` : String(menuId);
}

/** Harga satuan menu setelah ditambah extra. extras: [{ price, quantity }] */
export function unitPriceWithExtras(menuPrice, extras = []) {
  return menuPrice + extras.reduce((sum, e) => sum + (e.price || 0) * (e.quantity || 0), 0);
}

/**
 * Total kebutuhan bahan untuk seluruh pesanan.
 * items: [{ quantity, menuIngredients: [{ ingredientId, quantity }], extras: [{ quantity, ingredients: [{ ingredientId, quantity }] }] }]
 * Return: Map ingredientId -> jumlah yang dibutuhkan
 */
export function aggregateIngredientNeeds(items) {
  const needs = new Map();
  const add = (id, amount) => needs.set(id, (needs.get(id) || 0) + amount);
  for (const item of items) {
    for (const mi of item.menuIngredients || []) {
      add(mi.ingredientId, Number(mi.quantity) * item.quantity);
    }
    for (const ex of item.extras || []) {
      for (const ei of ex.ingredients || []) {
        add(ei.ingredientId, Number(ei.quantity) * ex.quantity * item.quantity);
      }
    }
  }
  return needs;
}

/** ID bahan yang stoknya tidak cukup. stock: Map/obj ingredientId -> stok sekarang */
export function findInsufficient(needs, stock) {
  const get = (id) => Number(stock instanceof Map ? stock.get(id) : stock[id]) || 0;
  return [...needs.entries()].filter(([id, need]) => get(id) + 1e-9 < need).map(([id]) => id);
}

/** Teks ringkas extra untuk struk/riwayat. Contoh: "Keju x2, Telur" */
export function formatExtras(extras = []) {
  return extras
    .filter((e) => e.quantity > 0)
    .map((e) => (e.quantity > 1 ? `${e.name} x${e.quantity}` : e.name))
    .join(', ');
}
