import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';

// Ringkasan pengeluaran untuk catatan aktivitas, contoh: "Packaging (plastik) Rp8000"
const summarize = (e) => `${e.category}${e.description ? ` (${e.description})` : ''} Rp${e.amount}`;

export async function PUT(request, { params }) {
  try {
    const { id } = await params;
    const body = await request.json();
    const { category, description, amount, date } = body;

    const before = await prisma.expense.findUnique({ where: { id: parseInt(id) } });
    if (!before) return apiError('Pengeluaran tidak ditemukan', 404);

    const expense = await prisma.expense.update({
      where: { id: parseInt(id) },
      data: {
        ...(category && { category }),
        ...(description !== undefined && { description }),
        ...(amount && { amount: parseInt(amount) }),
        ...(date && { date: new Date(date) }),
      },
    });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: {
          userId: parseInt(userId),
          action: 'UPDATE_EXPENSE',
          detail: `Mengubah pengeluaran: ${summarize(expense)}${before.amount !== expense.amount ? `, sebelumnya Rp${before.amount}` : ''}`,
        },
      });
    }

    return apiResponse(expense);
  } catch (error) {
    console.error('Update expense error:', error);
    return apiError('Gagal mengupdate pengeluaran', 500);
  }
}

export async function DELETE(request, { params }) {
  try {
    const { id } = await params;

    const existing = await prisma.expense.findUnique({ where: { id: parseInt(id) } });
    if (!existing) return apiError('Pengeluaran tidak ditemukan', 404);

    await prisma.expense.delete({
      where: { id: parseInt(id) },
    });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: {
          userId: parseInt(userId),
          action: 'DELETE_EXPENSE',
          detail: `Menghapus pengeluaran: ${summarize(existing)}`,
        },
      });
    }

    return apiResponse({ message: 'Pengeluaran berhasil dihapus' });
  } catch (error) {
    console.error('Delete expense error:', error);
    return apiError('Gagal menghapus pengeluaran', 500);
  }
}
