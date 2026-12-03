import { PageHeader } from "@/components/shared/page-header"
import { BookingsList } from "@/features/bookings/bookings-list"
import { BASE } from "./base"

/** Every booking on the platform, searchable by reference, cargo or customer. */
export function AdminBookingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Bookings" description="All requests across Freight, Materials and Moving." />
      <BookingsList scope="admin" showCustomer detailPath={(id) => `${BASE}/bookings/${id}`} />
    </div>
  )
}
