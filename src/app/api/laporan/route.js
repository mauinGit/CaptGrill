 import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET laporan pemasukan & pengeluaran
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    if (!from || !to) {
      return apiError('Parameter from dan to harus diisi', 400);
    }

    const startDate = new Date(from);
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(to);
    endDate.setHours(23, 59, 59, 999);

    // Semua transaksi periode ini (penjualan + makan karyawan)
    const allTransactions = await prisma.transaction.findMany({
      where: {
        createdAt: { gte: startDate, lte: endDate },
        status: 'COMPLETED',
      },
      include: {
        user: { select: { name: true } },
        details: {
          include: {
            menu: { select: { name: true } },
            extras: { select: { extraId: true, name: true, price: true, quantity: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const transactions = allTransactions;
    // Transaksi yang diberi diskon (makan karyawan, keluarga, promo, dll) ditampilkan terpisah
    const discountedTransactions = allTransactions.filter((t) => t.discount > 0);
    const totalDiscount = discountedTransactions.reduce((sum, t) => sum + t.discount, 0);

    const totalIncome = transactions.reduce((sum, t) => sum + t.finalPrice, 0);

    // Payment method breakdown
    const paymentBreakdown = { Cash: 0, Grab: 0, QRIS: 0, GoFood: 0 };
    transactions.forEach((t) => {
      const method = t.paymentMethod || 'Cash';
      if (paymentBreakdown.hasOwnProperty(method)) {
        paymentBreakdown[method] += t.finalPrice;
      } else {
        // Map old methods to closest match
        paymentBreakdown['Cash'] += t.finalPrice;
      }
    });

    // Get expenses
    const expenses = await prisma.expense.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
      },
      orderBy: { date: 'desc' },
    });

    const totalExpense = expenses.reduce((sum, e) => sum + e.amount, 0);

    // Pesanan yang dibatalkan admin (tidak dihitung di pendapatan)
    const cancelledTransactions = await prisma.transaction.findMany({
      where: { createdAt: { gte: startDate, lte: endDate }, status: 'CANCELLED' },
      include: {
        user: { select: { name: true } },
        details: {
          include: {
            menu: { select: { name: true } },
            extras: { select: { extraId: true, name: true, price: true, quantity: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return apiResponse({
      period: { from, to },
      totalIncome,
      totalExpense,
      profit: totalIncome - totalExpense,
      paymentBreakdown,
      transactions,
      discountedTransactions,
      totalDiscount,
      cancelledTransactions,
      expenses,
    });
  } catch (error) {
    console.error('Get report error:', error);
    return apiError('Gagal mengambil laporan', 500);
  }
}
