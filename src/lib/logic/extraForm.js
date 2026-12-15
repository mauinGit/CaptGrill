/** Validasi & rapikan isian form extra (dipakai POST /api/extra dan PUT /api/extra/[id]). */
export function parseExtraBody(body = {}) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const price = parseInt(body.price);
  if (!name) return { error: 'Nama extra harus diisi' };
  if (!Number.isInteger(price) || price < 0) return { error: 'Harga extra tidak valid' };

  const ingredients = (body.ingredients || [])
    .map((i) => ({ ingredientId: parseInt(i.ingredientId), quantity: parseFloat(i.quantity) }))
    .filter((i) => i.ingredientId && i.quantity > 0);
  if (new Set(ingredients.map((i) => i.ingredientId)).size !== ingredients.length) {
    return { error: 'Ada bahan yang dipilih lebih dari sekali' };
  }
  const menuIds = [...new Set((body.menuIds || []).map((id) => parseInt(id)).filter(Boolean))];

  return {
    data: { name, price, isAvailable: body.isAvailable !== false },
    ingredients,
    menuIds,
  };
}

export const includeExtra = {
  ingredients: { include: { ingredient: { select: { id: true, name: true, unit: true, stock: true } } } },
  menus: { select: { menuId: true, menu: { select: { name: true } } } },
};
