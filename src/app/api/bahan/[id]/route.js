import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';

// UPDATE ingredient data (name, unit, minStock, category - NO stock field)
export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { name, unit, minStock, category, kasirCanRestock } = body;

    const ingredient = await prisma.ingredient.update({
      where: { id: parseInt(id) },
      data: {
        ...(name && { name }),
        ...(unit && { unit }),
        ...(minStock !== undefined && { minStock: parseFloat(minStock) }),
        ...(category !== undefined && { category: category || null }),
        ...(typeof kasirCanRestock === 'boolean' && { kasirCanRestock }),
        // NOTE: stok tidak diubah di sini, pakai PATCH (tambah / koreksi stok)
      },
    });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: {
          userId: parseInt(userId),
          action: 'UPDATE_INGREDIENT',
          detail: `Mengupdate data bahan: ${ingredient.name}`,
        },
      });
    }

    return apiResponse(ingredient);
  } catch (error) {
    console.error('Update ingredient error:', error);
    return apiError('Gagal mengupdate bahan', 500);
  }
}

// UBAH STOK
// - { addStock }            → tambah stok (restock), harus > 0
// - { setStock }            → ubah stok ke jumlah baru (boleh lebih besar/kecil, minimal 0)
export async function PATCH(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { addStock, setStock } = body;
    const isCorrection = setStock !== undefined && setStock !== null && setStock !== '';

    const current = await prisma.ingredient.findUnique({ where: { id: parseInt(id) } });
    if (!current) return apiError('Bahan tidak ditemukan', 404);

    const before = parseFloat(current.stock);
    let newStock;
    let detail;
    let action;

    if (isCorrection) {
      newStock = parseFloat(setStock);
      if (!Number.isFinite(newStock) || newStock < 0) {
        return apiError('Jumlah stok tidak boleh kurang dari 0', 400);
      }
      const diff = newStock - before;
      const diffText = diff === 0 ? 'tidak berubah' : diff > 0 ? `bertambah ${diff}` : `berkurang ${Math.abs(diff)}`;
      action = 'ADJUST_STOCK';
      detail = `Ubah stok ${current.name}: ${before} → ${newStock} ${current.unit} (${diffText})`;
    } else {
      const amount = parseFloat(addStock);
      if (!Number.isFinite(amount) || amount <= 0) {
        return apiError('Jumlah tambah stok harus lebih dari 0', 400);
      }
      newStock = before + amount;
      action = 'RESTOCK_INGREDIENT';
      detail = `Restock bahan: ${current.name} +${amount} ${current.unit} (total: ${newStock} ${current.unit})`;
    }

    const ingredient = await prisma.ingredient.update({
      where: { id: parseInt(id) },
      data: { stock: newStock },
    });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: { userId: parseInt(userId), action, detail },
      });
    }

    return apiResponse(ingredient);
  } catch (error) {
    console.error('Update stock error:', error);
    return apiError('Gagal mengubah stok', 500);
  }
}

// HAPUS BAHAN
// - Bahan yang menjadi HASIL resep tidak bisa dihapus sebelum resepnya dihapus.
// - Bahan yang dipakai di komposisi menu/resep butuh konfirmasi (?force=1),
//   karena ikut terhapus dari komposisi tersebut.
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const ingredientId = parseInt(id);
    const force = new URL(request.url).searchParams.get('force') === '1';

    const ingredient = await prisma.ingredient.findUnique({
      where: { id: ingredientId },
      include: {
        recipes: { select: { name: true } },
        menuIngredients: { select: { menu: { select: { name: true } } } },
        recipeCompositions: { select: { recipe: { select: { name: true } } } },
        extraIngredients: { select: { extra: { select: { name: true } } } },
      },
    });
    if (!ingredient) return apiError('Bahan tidak ditemukan', 404);

    if (ingredient.recipes.length > 0) {
      const names = ingredient.recipes.map((r) => r.name).join(', ');
      return apiError(
        `"${ingredient.name}" adalah hasil dari resep ${names}. Hapus resep tersebut dulu di menu Pembuatan Bahan, lalu hapus bahan ini.`,
        409
      );
    }

    const menus = [...new Set(ingredient.menuIngredients.map((m) => m.menu.name))];
    const recipes = [...new Set(ingredient.recipeCompositions.map((c) => c.recipe.name))];
    const extras = [...new Set(ingredient.extraIngredients.map((e) => e.extra.name))];
    if (!force && (menus.length > 0 || recipes.length > 0 || extras.length > 0)) {
      return Response.json(
        {
          error: `"${ingredient.name}" masih dipakai di menu atau resep.`,
          needsConfirm: true,
          usedIn: { menus, recipes, extras },
        },
        { status: 409 }
      );
    }

    await prisma.ingredient.delete({ where: { id: ingredientId } });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      const usage = [
        menus.length ? `menu: ${menus.join(', ')}` : '',
        recipes.length ? `resep: ${recipes.join(', ')}` : '',
        extras.length ? `extra: ${extras.join(', ')}` : '',
      ].filter(Boolean).join('; ');
      await prisma.log.create({
        data: {
          userId: parseInt(userId),
          action: 'DELETE_INGREDIENT',
          detail: `Menghapus bahan: ${ingredient.name}${usage ? ` (ikut dihapus dari ${usage})` : ''}`,
        },
      });
    }

    return apiResponse({ message: 'Bahan berhasil dihapus' });
  } catch (error) {
    console.error('Delete ingredient error:', error);
    return apiError('Gagal menghapus bahan', 500);
  }
}
