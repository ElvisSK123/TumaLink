import { PageHeader } from "@/components/shared/page-header"
import { NewBookingForm } from "@/features/bookings/new-booking-form"
import { BASE } from "./base"

/** Request transport: freight, construction materials or a move. */
export function CustomerNewBookingPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader title="New booking" description="Describe the job. Verified transporters send quotations and you choose the best one." />
      <NewBookingForm detailPath={(id) => `${BASE}/bookings/${id}`} />
    </div>
  )
}
