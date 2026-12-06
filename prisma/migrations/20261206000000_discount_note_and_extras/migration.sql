-- Catatan diskon & extra menu.
-- Hanya MENAMBAH kolom/tabel baru; tidak ada data lama yang dihapus atau diubah.
-- Transaksi lama tetap apa adanya (catatan diskonnya kosong).

-- AlterTable
ALTER TABLE "transactions" ADD COLUMN     "discountNote" VARCHAR(255);

-- CreateTable
CREATE TABLE "extras" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "price" INTEGER NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "extras_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extra_ingredients" (
    "id" SERIAL NOT NULL,
    "extraId" INTEGER NOT NULL,
    "ingredientId" INTEGER NOT NULL,
    "quantity" DECIMAL(65,30) NOT NULL,

    CONSTRAINT "extra_ingredients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_extras" (
    "menuId" INTEGER NOT NULL,
    "extraId" INTEGER NOT NULL,

    CONSTRAINT "menu_extras_pkey" PRIMARY KEY ("menuId","extraId")
);

-- CreateTable
CREATE TABLE "transaction_detail_extras" (
    "id" SERIAL NOT NULL,
    "detailId" INTEGER NOT NULL,
    "extraId" INTEGER,
    "name" VARCHAR(100) NOT NULL,
    "price" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "transaction_detail_extras_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "extra_ingredients_extraId_ingredientId_key" ON "extra_ingredients"("extraId", "ingredientId");

-- AddForeignKey
ALTER TABLE "extra_ingredients" ADD CONSTRAINT "extra_ingredients_extraId_fkey" FOREIGN KEY ("extraId") REFERENCES "extras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extra_ingredients" ADD CONSTRAINT "extra_ingredients_ingredientId_fkey" FOREIGN KEY ("ingredientId") REFERENCES "ingredients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_extras" ADD CONSTRAINT "menu_extras_menuId_fkey" FOREIGN KEY ("menuId") REFERENCES "menus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_extras" ADD CONSTRAINT "menu_extras_extraId_fkey" FOREIGN KEY ("extraId") REFERENCES "extras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_detail_extras" ADD CONSTRAINT "transaction_detail_extras_detailId_fkey" FOREIGN KEY ("detailId") REFERENCES "transaction_details"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transaction_detail_extras" ADD CONSTRAINT "transaction_detail_extras_extraId_fkey" FOREIGN KEY ("extraId") REFERENCES "extras"("id") ON DELETE SET NULL ON UPDATE CASCADE;

