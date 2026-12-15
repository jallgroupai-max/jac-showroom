-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "cardImageOffsetX" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "cardImageOffsetY" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- Desplazamiento de la foto en la card del catálogo, en fracción del tamaño de
-- la imagen (espejo de CARD_IMAGE_OFFSET_MAX en src/lib/card-image.ts).
ALTER TABLE "Vehicle"
  ADD CONSTRAINT "Vehicle_cardImageOffsetX_check" CHECK ("cardImageOffsetX" BETWEEN -1 AND 1),
  ADD CONSTRAINT "Vehicle_cardImageOffsetY_check" CHECK ("cardImageOffsetY" BETWEEN -1 AND 1);
