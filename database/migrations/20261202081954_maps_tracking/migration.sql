-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "estimatedDurationMinutes" INTEGER;

-- AlterTable
ALTER TABLE "TrackingEvent" ADD COLUMN     "accuracyMeters" INTEGER,
ADD COLUMN     "heading" INTEGER,
ADD COLUMN     "speedKph" INTEGER;
