-- AlterTable
ALTER TABLE "PointOfInterest" ADD COLUMN     "zoomScale" DOUBLE PRECISION,
ADD COLUMN     "zoomX" DOUBLE PRECISION,
ADD COLUMN     "zoomY" DOUBLE PRECISION;

-- Zoom exterior: los tres campos juntos o ninguno (zoomScale null = sin zoom),
-- escala >1 y <=4, foco normalizado 0–1.
ALTER TABLE "PointOfInterest"
  ADD CONSTRAINT "PointOfInterest_zoom_all_or_none_check"
    CHECK (("zoomScale" IS NULL) = ("zoomX" IS NULL) AND ("zoomScale" IS NULL) = ("zoomY" IS NULL)),
  ADD CONSTRAINT "PointOfInterest_zoomScale_check" CHECK ("zoomScale" > 1 AND "zoomScale" <= 4),
  ADD CONSTRAINT "PointOfInterest_zoomX_check" CHECK ("zoomX" BETWEEN 0 AND 1),
  ADD CONSTRAINT "PointOfInterest_zoomY_check" CHECK ("zoomY" BETWEEN 0 AND 1);
