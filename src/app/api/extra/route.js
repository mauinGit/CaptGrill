import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';
import { parseExtraBody, includeExtra } from '@/lib/logic/extraForm';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET semua extra (dengan bahan & menu yang memakainya)
export async function GET() {
  try {
    const extras = await prisma.extra.findMany({
      include: includeExtra,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return apiResponse(extras);
  } catch (error) {
    console.error('Get extras error:', error);
    return apiError('Gagal mengambil data extra', 500);
  }
}

// CREATE extra
export async function POST(request) {
  try {
    const parsed = parseExtraBody(await request.json());
    if (parsed.error) return apiError(parsed.error, 400);

    const last = await prisma.extra.aggregate({ _max: { sortOrder: true } });
    const extra = await prisma.extra.create({
      data: {
        ...parsed.data,
        sortOrder: (last._max.sortOrder ?? 0) + 1,
        ingredients: { create: parsed.ingredients },
        menus: { create: parsed.menuIds.map((menuId) => ({ menuId })) },
      },
      include: includeExtra,
    });

    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: { userId: parseInt(userId), action: 'CREATE_EXTRA', detail: `Menambahkan extra: ${extra.name} (Rp${extra.price})` },
      });
    }

    return apiResponse(extra, 201);
  } catch (error) {
    console.error('Create extra error:', error);
    return apiError('Gagal menambahkan extra', 500);
  }
}
