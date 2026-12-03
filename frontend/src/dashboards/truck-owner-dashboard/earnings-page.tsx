import { EarningsPage } from "@/features/payments/earnings-page"
import { BASE } from "./base"

/** Earnings from completed jobs, payouts received and balance owed. */
export function TruckOwnerEarningsPage() {
  return <EarningsPage bookingPath={(id) => `${BASE}/bookings/${id}`} />
}
