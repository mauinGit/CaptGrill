/**
 * Keterlambatan absensi & potongan gaji.
 *
 * Aturan owner:
 * - Jam masuk Shift 1 08:30, Shift 2 15:00 (WIB).
 * - Lewat dari jam masuk dipotong Rp1.000 per menit, maksimal Rp15.000 per sekali absen.
 * - Absen "Buat Bahan" tidak punya jam masuk, jadi tidak dihitung telat.
 *
 * Jam absen (clockIn) tersimpan dalam UTC, sedangkan jam masuk memakai WIB (UTC+7),
 * jadi dikonversi dulu supaya hasilnya sama di laptop lokal maupun server Vercel.
 */

export const WIB_OFFSET_MINUTES = 7 * 60;

/** Jumlah menit telat (bilangan bulat, minimal 0). 08:30:59 masih dianggap 0 menit. */
export function hitungMenitTelat(clockIn, purpose, shiftStart, offsetMinutes = WIB_OFFSET_MINUTES) {
  const start = shiftStart?.[purpose];
  if (!start || !clockIn) return 0;

  const waktu = new Date(clockIn);
  if (Number.isNaN(waktu.getTime())) return 0;

  // Geser ke "jam dinding" WIB lalu baca dengan getter UTC
  const lokal = new Date(waktu.getTime() + offsetMinutes * 60000);
  const [jam, menit] = start.split(':').map(Number);
  const mulai = Date.UTC(lokal.getUTCFullYear(), lokal.getUTCMonth(), lokal.getUTCDate(), jam, menit);

  return Math.max(0, Math.floor((lokal.getTime() - mulai) / 60000));
}

/** Potongan untuk satu kali absen: menit x tarif, tidak lebih dari batas maksimal. */
export function hitungPotonganTelat(menitTelat, perMenit, maksimal) {
  if (!(menitTelat > 0)) return 0;
  return Math.min(Math.round(menitTelat * perMenit), maksimal);
}

/** Info telat untuk satu absensi, sesuai pengaturan absensi. */
export function infoTelat(attendance, config) {
  const menit = hitungMenitTelat(attendance.clockIn, attendance.purpose || 'Shift 1', config.shiftStart);
  return {
    lateMinutes: menit,
    latePenalty: hitungPotonganTelat(menit, config.latePenaltyPerMinute, config.latePenaltyMax),
  };
}

/** Total menit telat & total potongan dari daftar absensi (hanya yang valid). */
export function totalPotonganTelat(attendances, config) {
  return attendances.reduce(
    (acc, a) => {
      const { lateMinutes, latePenalty } = infoTelat(a, config);
      acc.lateMinutes += lateMinutes;
      acc.latePenalty += latePenalty;
      if (lateMinutes > 0) acc.lateCount += 1;
      return acc;
    },
    { lateMinutes: 0, latePenalty: 0, lateCount: 0 }
  );
}
