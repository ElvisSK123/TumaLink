import { EarningsPage } from "@/features/payments/earnings-page"
import { BASE } from "./base"

/** Earnings from completed jobs, payouts received and balance owed. */
export function TransportCompanyEarningsPage() {
  return <EarningsPage bookingPath={(id) => `${BASE}/bookings/${id}`} />
}
