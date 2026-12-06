import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';
import { parseExtraBody, includeExtra } from '@/lib/logic/extraForm';

// UPDATE extra (nama, harga, tersedia, bahan, menu yang boleh memakai)
export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const extraId = parseInt(id);
    const parsed = parseExtraBody(await request.json());
    if (parsed.error) return apiError(parsed.error, 400);

    const exists = await prisma.extra.findUnique({ where: { id: extraId }, select: { id: true } });
    if (!exists) return apiError('Extra tidak ditemukan', 404);

    const extra = await prisma.$transaction(async (tx) => {
      await tx.extraIngredient.deleteMany({ where: { extraId } });
      await tx.menuExtra.deleteMany({ where: { extraId } });
      return tx.extra.update({
        where: { id: extraId },
        data: {
          ...parsed.data,
          ingredients: { create: parsed.ingredients },
          menus: { create: parsed.menuIds.map((menuId) => ({ menuId })) },
        },
        include: includeExtra,
      });
    }, { timeout: 15000 });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: { userId: parseInt(userId), action: 'UPDATE_EXTRA', detail: `Mengubah extra: ${extra.name} (Rp${extra.price})` },
      });
    }

    return apiResponse(extra);
  } catch (error) {
    console.error('Update extra error:', error);
    return apiError('Gagal mengubah extra', 500);
  }
}

// DELETE extra. Riwayat transaksi tetap aman karena nama & harga extra disimpan di transaksi.
export async function DELETE(request, { params }) {
  try {
    const { id } = await params;
    const extra = await prisma.extra.delete({ where: { id: parseInt(id) } });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: { userId: parseInt(userId), action: 'DELETE_EXTRA', detail: `Menghapus extra: ${extra.name}` },
      });
    }

    return apiResponse({ message: 'Extra berhasil dihapus' });
  } catch (error) {
    console.error('Delete extra error:', error);
    return apiError('Gagal menghapus extra', 500);
  }
}
