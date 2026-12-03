import { Link } from "react-router"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { PageHeader } from "@/components/shared/page-header"
import { BookingsList } from "@/features/bookings/bookings-list"
import { BASE } from "./base"

/** All of the customer's bookings, with search and filters. */
export function CustomerBookingsPage() {
  const newBooking = (
    <Button asChild>
      <Link to={`${BASE}/new`}>
        <Plus /> New booking
      </Link>
    </Button>
  )
  return (
    <div className="space-y-6">
      <PageHeader title="My bookings" description="Track quotations, trips and deliveries." actions={newBooking} />
      <BookingsList scope="mine" detailPath={(id) => `${BASE}/bookings/${id}`} emptyAction={newBooking} />
    </div>
  )
}
