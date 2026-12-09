-- CreateEnum
CREATE TYPE "PoiCardLayout" AS ENUM ('IMAGE_TOP', 'IMAGE_SIDE');

-- AlterTable
ALTER TABLE "PointOfInterest" ADD COLUMN     "cardLayout" "PoiCardLayout" NOT NULL DEFAULT 'IMAGE_TOP';
