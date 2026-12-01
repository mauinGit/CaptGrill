-- Potongan gaji karena terlambat absen (Shift 1 08:30, Shift 2 15:00 WIB).
-- Default 0 supaya data gaji lama tidak berubah.
ALTER TABLE "salary" ADD COLUMN "lateMinutes" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "salary" ADD COLUMN "latePenalty" INTEGER NOT NULL DEFAULT 0;
