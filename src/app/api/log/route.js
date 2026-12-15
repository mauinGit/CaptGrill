import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';
import { actionsForCategory, HIDDEN_IN_UTAMA, wibDayStart, wibDayEnd } from '@/lib/logic/activity';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// GET /api/log  (khusus admin)
//   category = utama | produksi | stok | penjualan | pengeluaran | absensi | gaji | data | login | semua
//   userId   = hanya aktivitas satu orang
//   role     = ADMIN | KASIR (hanya aktivitas akun dengan peran ini)
//   from, to = YYYY-MM-DD (hari WIB)
//   before   = id log terakhir yang sudah tampil (untuk "Muat lebih banyak")
//   limit    = jumlah per halaman (maks 200)
// Catatan: log tidak lagi dihapus otomatis, supaya riwayat aktivitas tetap utuh.
export async function GET(request) {
  try {
    if (request.headers.get('x-user-role') !== 'ADMIN') {
      return apiError('Hanya admin yang bisa melihat aktivitas', 403);
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit')) || 50, 1), 200);
    const category = searchParams.get('category') || 'semua';
    const userId = parseInt(searchParams.get('userId'));
    const before = parseInt(searchParams.get('before'));
    const role = searchParams.get('role');
    const from = searchParams.get('from');
    const to = searchParams.get('to');

    const where = {};
    if (category === 'utama') {
      where.action = { notIn: HIDDEN_IN_UTAMA };
    } else if (category !== 'semua') {
      const actions = actionsForCategory(category);
      if (!actions) return apiError('Kategori tidak dikenal', 400);
      where.action = { in: actions };
    }
    if (Number.isInteger(userId)) where.userId = userId;
    if (role === 'ADMIN' || role === 'KASIR') where.user = { role };
    if (Number.isInteger(before)) where.id = { lt: before };
    if ((from && DATE_RE.test(from)) || (to && DATE_RE.test(to))) {
      where.createdAt = {};
      if (from && DATE_RE.test(from)) where.createdAt.gte = wibDayStart(from);
      if (to && DATE_RE.test(to)) where.createdAt.lte = wibDayEnd(to);
    }

    const rows = await prisma.log.findMany({
      where,
      include: { user: { select: { id: true, name: true, role: true } } },
      orderBy: { id: 'desc' },
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    return apiResponse({ logs: hasMore ? rows.slice(0, limit) : rows, hasMore });
  } catch (error) {
    console.error('Get logs error:', error);
    return apiError('Gagal mengambil aktivitas', 500);
  }
}
