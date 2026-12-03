-- AlterTable
ALTER TABLE "Booking" ADD COLUMN     "confirmedAt" TIMESTAMP(3),
ADD COLUMN     "dropoffContactPhone" TEXT,
ADD COLUMN     "materialCost" DECIMAL(18,2),
ADD COLUMN     "materialUnitPrice" DECIMAL(18,2),
ADD COLUMN     "pickupContactPhone" TEXT,
ADD COLUMN     "supplierMaterialId" UUID;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_supplierMaterialId_fkey" FOREIGN KEY ("supplierMaterialId") REFERENCES "SupplierMaterial"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Booking references: TL-YYMM-000001. The number comes from a sequence so concurrent bookings never collide.
CREATE SEQUENCE IF NOT EXISTS "booking_reference_seq" START 1;
