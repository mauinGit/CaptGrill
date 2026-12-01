import prisma from '@/lib/prisma';
import { apiResponse, apiError } from '@/lib/utils';
import { haversineDistance, isLocationValid } from '@/lib/logic/absensi';
import { getAttendanceConfig } from '@/lib/attendanceConfig';
import { infoTelat } from '@/lib/logic/keterlambatan';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

// GET attendance records
export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const date = searchParams.get('date');

    const where = {};
    if (userId) where.userId = parseInt(userId);
    if (date) {
      where.date = new Date(date);
    } else if (from && to) {
      where.date = {
        gte: new Date(from),
        lte: new Date(to),
      };
    }

    const attendances = await prisma.attendance.findMany({
      where,
      include: {
        user: { select: { name: true, username: true } },
      },
      orderBy: { clockIn: 'desc' },
    });

    // Tambahkan info telat (menit & potongan) untuk ditampilkan di halaman absensi
    const config = getAttendanceConfig();
    return apiResponse(attendances.map((a) => ({ ...a, ...infoTelat(a, config) })));
  } catch (error) {
    console.error('Get attendance error:', error);
    return apiError('Gagal mengambil data absensi', 500);
  }
}

// CREATE attendance
export async function POST(request) {
  try {
    const body = await request.json();
    const { photo, latitude, longitude, purpose } = body;
    const userId = request.headers.get('x-user-id');

    if (!userId) {
      return apiError('User tidak teridentifikasi', 401);
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const attendancePurpose = purpose || 'Shift 1';

    // Check if already attended today for this purpose
    const existing = await prisma.attendance.findUnique({
      where: {
        userId_date_purpose: {
          userId: parseInt(userId),
          date: today,
          purpose: attendancePurpose,
        },
      },
    });

    if (existing) {
      return apiError(`Anda sudah melakukan absensi "${attendancePurpose}" hari ini`, 400);
    }

    // Validate GPS distance using tested haversine logic
    const { storeLat, storeLng: storeLon, maxDistance: maxDist } = getAttendanceConfig();

    const userLat = parseFloat(latitude);
    const userLng = parseFloat(longitude);

    if (!isNaN(userLat) && !isNaN(userLng)) {
      const distance = haversineDistance(userLat, userLng, storeLat, storeLon);

      if (!isLocationValid(distance, maxDist)) {
        return apiError(
          `Lokasi Anda terlalu jauh (${Math.round(distance)} meter, maksimal ${maxDist} meter)`,
          400
        );
      }
    }

    const baseData = {
      userId: parseInt(userId),
      photo: photo || null,
      latitude: latitude ? parseFloat(latitude) : null,
      longitude: longitude ? parseFloat(longitude) : null,
      date: today,
    };

    // Satu orang pegang Shift 1 & Shift 2: cukup absen sekali (Shift 1),
    // Shift 2 ikut dicatat supaya gaji dihitung 2 shift.
    const wantsDoubleShift = body.doubleShift === true && attendancePurpose === 'Shift 1';
    const shift2Exists = wantsDoubleShift
      ? await prisma.attendance.findUnique({
          where: { userId_date_purpose: { userId: parseInt(userId), date: today, purpose: 'Shift 2' } },
        })
      : null;

    const [attendance, shift2] = await prisma.$transaction(async (tx) => {
      const first = await tx.attendance.create({
        data: { ...baseData, purpose: attendancePurpose },
        include: { user: { select: { name: true } } },
      });
      const second =
        wantsDoubleShift && !shift2Exists
          ? await tx.attendance.create({
              data: { ...baseData, purpose: 'Shift 2', clockIn: first.clockIn },
              include: { user: { select: { name: true } } },
            })
          : null;
      return [first, second];
    });

    const config = getAttendanceConfig();
    const telat = infoTelat(attendance, config);
    const jam = new Date(attendance.clockIn).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' });

    await prisma.log.create({
      data: {
        userId: parseInt(userId),
        action: 'ATTENDANCE',
        detail: `Absensi ${shift2 ? 'Shift 1 + Shift 2 (pegang 2 shift)' : attendancePurpose} berhasil pada ${jam} WIB${telat.lateMinutes ? ` (telat ${telat.lateMinutes} menit, potongan Rp${telat.latePenalty})` : ''}`,
      },
    });

    return apiResponse(
      { ...attendance, ...telat, shift2: shift2 ? { ...shift2, ...infoTelat(shift2, config) } : null },
      201
    );
  } catch (error) {
    console.error('Create attendance error:', error);
    return apiError('Gagal melakukan absensi', 500);
  }
}

