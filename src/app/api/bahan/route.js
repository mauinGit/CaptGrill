import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Category sort priority: Bahan(1) → Sayur(2) → Bumbu(3) → Packaging(4) → null(5)
const CATEGORY_ORDER = { 'Bahan': 1, 'Sayur': 2, 'Bumbu': 3, 'Packaging': 4 };

// GET all ingredients
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get('search') || '';
    const sort = searchParams.get('sort') || 'kategori'; // 'kategori' or 'abjad'

    const ingredients = await prisma.ingredient.findMany({
      where: search ? {
        name: { contains: search },
      } : undefined,
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    // Urut per kategori, lalu sesuai urutan yang diatur admin (sortOrder), lalu abjad
    if (sort === 'kategori') {
      ingredients.sort((a, b) => {
        const catA = CATEGORY_ORDER[a.category] || 99;
        const catB = CATEGORY_ORDER[b.category] || 99;
        if (catA !== catB) return catA - catB;
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        return a.name.localeCompare(b.name);
      });
    }

    return apiResponse(ingredients);
  } catch (error) {
    console.error('Get ingredients error:', error);
    return apiError('Gagal mengambil data bahan', 500);
  }
}

// CREATE ingredient
export async function POST(request) {
  try {
    const body = await request.json();
    const { name, unit, stock, minStock, category, kasirCanRestock } = body;

    if (!name || !unit) {
      return apiError('Nama dan satuan harus diisi', 400);
    }

    // Check duplicate name
    const existing = await prisma.ingredient.findFirst({ where: { name: { equals: name } } });
    if (existing) {
      return apiError(`Bahan dengan nama "${name}" sudah ada`, 400);
    }

    // Bahan baru diletakkan di urutan paling akhir
    const last = await prisma.ingredient.aggregate({ _max: { sortOrder: true } });

    const ingredient = await prisma.ingredient.create({
      data: {
        sortOrder: (last._max.sortOrder ?? 0) + 1,
        name,
        unit,
        stock: parseFloat(stock) || 0,
        minStock: parseFloat(minStock) || 0,
        category: category || null,
        kasirCanRestock: kasirCanRestock === true,
      },
    });

    // Log
    const userId = request.headers.get('x-user-id');
    if (userId) {
      await prisma.log.create({
        data: {
          userId: parseInt(userId),
          action: 'CREATE_INGREDIENT',
          detail: `Menambahkan bahan: ${name}`,
        },
      });
    }

    return apiResponse(ingredient, 201);
  } catch (error) {
    console.error('Create ingredient error:', error);
    return apiError('Gagal menambahkan bahan', 500);
  }
}
