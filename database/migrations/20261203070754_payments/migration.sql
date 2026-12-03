-- AlterTable
ALTER TABLE "LedgerEntry" ADD COLUMN     "externalReference" TEXT,
ADD COLUMN     "method" "PaymentProvider",
ADD COLUMN     "recordedById" UUID;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "confirmationNote" TEXT,
ADD COLUMN     "confirmedById" UUID,
ADD COLUMN     "lastCheckedAt" TIMESTAMP(3),
ADD COLUMN     "providerTransactionId" TEXT,
ADD COLUMN     "reference" TEXT NOT NULL,
ADD COLUMN     "refundedAt" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Payment references: TLP-YYMM-000001, numbered by a sequence so concurrent payments never collide.
CREATE SEQUENCE IF NOT EXISTS "payment_reference_seq" START 1;
