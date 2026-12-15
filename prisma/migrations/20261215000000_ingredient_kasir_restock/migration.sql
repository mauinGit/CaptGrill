-- Bahan yang boleh ditambah stoknya oleh kasir (default: tidak). Hanya menambah kolom.
ALTER TABLE "ingredients" ADD COLUMN "kasirCanRestock" BOOLEAN NOT NULL DEFAULT false;
