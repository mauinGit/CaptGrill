import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const MAX_PER_INPUT = 100000;

// GET: daftar bahan yang boleh ditambah stoknya oleh kasir
export async function GET() {
  try {
    const ingredients = await prisma.ingredient.findMany({
      where: { kasirCanRestock: true },
      select: { id: true, name: true, unit: true, stock: true, minStock: true, category: true },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return apiResponse(ingredients);
  } catch (error) {
    console.error('Get kasir restock list error:', error);
    return apiError('Gagal mengambil daftar bahan', 500);
  }
}

// POST { ingredientId, amount }: kasir MENAMBAH stok bahan yang diizinkan admin.
// Tidak bisa mengurangi stok atau mengubah data bahan. Tercatat di Aktivitas.
export async function POST(request) {
  try {
    const userId = parseInt(request.headers.get('x-user-id'));
    if (!userId) return apiError('User tidak teridentifikasi', 401);

    const { ingredientId, amount } = await request.json();
    const qty = parseFloat(amount);
    if (!Number.isFinite(qty) || qty <= 0) return apiError('Jumlah tambah stok harus lebih dari 0', 400);
    if (qty > MAX_PER_INPUT) return apiError('Jumlah terlalu besar, periksa lagi angkanya', 400);

    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.ingredient.findUnique({ where: { id: parseInt(ingredientId) } });
      if (!current) throw Object.assign(new Error('Bahan tidak ditemukan'), { status: 404 });
      if (!current.kasirCanRestock && request.headers.get('x-user-role') !== 'ADMIN') {
        throw Object.assign(new Error('Bahan ini hanya bisa ditambah oleh admin'), { status: 403 });
      }

      const updated = await tx.ingredient.update({
        where: { id: current.id },
        data: { stock: { increment: qty } },
      });

      // Format sama dengan restock admin supaya terbaca di halaman Aktivitas
      await tx.log.create({
        data: {
          userId,
          action: 'RESTOCK_INGREDIENT',
          detail: `Restock bahan: ${current.name} +${qty} ${current.unit} (total: ${Number(updated.stock)} ${current.unit})`,
        },
      });

      return updated;
    });

    return apiResponse(result);
  } catch (error) {
    if (error.status) return apiError(error.message, error.status);
    console.error('Kasir restock error:', error);
    return apiError('Gagal menambah stok', 500);
  }
}
