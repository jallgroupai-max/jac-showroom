-- AlterTable
ALTER TABLE "Vehicle" ADD COLUMN     "interiorStartX" DOUBLE PRECISION,
ADD COLUMN     "interiorStartY" DOUBLE PRECISION,
ADD COLUMN     "interiorStartZoom" INTEGER;

-- Vista inicial del interior: punto X/Y juntos o ninguno (null = centro),
-- normalizados 0–1; zoom independiente en la escala de PSV 0–100 (null = 75).
ALTER TABLE "Vehicle"
  ADD CONSTRAINT "Vehicle_interiorStart_all_or_none_check"
    CHECK (("interiorStartX" IS NULL) = ("interiorStartY" IS NULL)),
  ADD CONSTRAINT "Vehicle_interiorStartX_check" CHECK ("interiorStartX" BETWEEN 0 AND 1),
  ADD CONSTRAINT "Vehicle_interiorStartY_check" CHECK ("interiorStartY" BETWEEN 0 AND 1),
  ADD CONSTRAINT "Vehicle_interiorStartZoom_check" CHECK ("interiorStartZoom" BETWEEN 0 AND 100);
