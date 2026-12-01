// Satu-satunya sumber pengaturan absensi.
// Diatur lewat environment variable (.env lokal / Environment Variables di Vercel):
//   STORE_LATITUDE, STORE_LONGITUDE  → koordinat resto
//   MAX_ATTENDANCE_DISTANCE          → radius maksimal absensi, dalam METER
//   SHIFT1_START, SHIFT2_START       → jam masuk (WIB), format "HH:MM"; default 08:30 & 15:00
//   LATE_PENALTY_PER_MINUTE          → potongan gaji per menit telat (Rp); default 1000
//   LATE_PENALTY_MAX                 → potongan maksimal per sekali absen (Rp); default 15000
// Server memakai nilai ini untuk validasi & hitung gaji, halaman Absensi Kasir mengambilnya
// lewat GET /api/absensi/config - jadi cukup ubah env lalu restart / redeploy.

function toNumber(value, fallback) {
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : fallback;
}

function toTime(value, fallback) {
  return typeof value === 'string' && /^\d{1,2}:\d{2}$/.test(value.trim()) ? value.trim() : fallback;
}

export function getAttendanceConfig() {
  return {
    storeLat: toNumber(process.env.STORE_LATITUDE, -6.2),
    storeLng: toNumber(process.env.STORE_LONGITUDE, 106.8),
    maxDistance: toNumber(process.env.MAX_ATTENDANCE_DISTANCE, 10),
    shiftStart: {
      'Shift 1': toTime(process.env.SHIFT1_START, '08:30'),
      'Shift 2': toTime(process.env.SHIFT2_START, '15:00'),
    },
    latePenaltyPerMinute: toNumber(process.env.LATE_PENALTY_PER_MINUTE, 1000),
    latePenaltyMax: toNumber(process.env.LATE_PENALTY_MAX, 15000),
  };
}
