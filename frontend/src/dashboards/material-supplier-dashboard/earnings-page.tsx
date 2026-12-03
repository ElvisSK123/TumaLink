import { EarningsPage } from "@/features/payments/earnings-page"
import { BASE } from "./base"

/** Material sales from completed orders, payouts received and balance owed. */
export function SupplierEarningsPage() {
  return <EarningsPage bookingPath={(id) => `${BASE}/orders/${id}`} upcomingLabel="Orders on the way" />
}
