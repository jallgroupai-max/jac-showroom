-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "cardImageScale" DOUBLE PRECISION NOT NULL DEFAULT 1;

-- Escala de la foto en la card del catálogo: 1 = tamaño base, rango 0.5–2
-- (espejo de CARD_IMAGE_SCALE en src/lib/card-image.ts).
ALTER TABLE "Vehicle"
  ADD CONSTRAINT "Vehicle_cardImageScale_check" CHECK ("cardImageScale" BETWEEN 0.5 AND 2);
