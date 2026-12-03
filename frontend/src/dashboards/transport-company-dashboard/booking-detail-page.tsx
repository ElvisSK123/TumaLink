import { useState } from "react"
import { useParams } from "react-router"
import { Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { BookingDetailView } from "@/features/bookings/booking-detail-view"
import { QuoteDialog } from "@/features/transport/quote-dialog"
import type { BookingDetail } from "@/types/domain"
import { BASE } from "./base"

/** A booking as this transporter sees it, with a quote button while it's open. */
export function TransportCompanyBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [quoting, setQuoting] = useState<BookingDetail | null>(null)
  return (
    <>
      <BookingDetailView
        id={id!}
        backTo={`${BASE}/requests`}
        backLabel="Booking requests"
        quoteAction={(b) =>
          (b.status === "AWAITING_QUOTES" || b.status === "QUOTED") && b.quotations.length === 0 ? (
            <Button onClick={() => setQuoting(b)}>
              <Send /> Send quote
            </Button>
          ) : null
        }
      />
      <QuoteDialog open={!!quoting} onOpenChange={(o) => !o && setQuoting(null)} booking={quoting ? { id: quoting.id, reference: quoting.reference, vehicleCategoryName: quoting.vehicleCategory?.name } : null} />
    </>
  )
}
