import { useParams } from "react-router"
import { BookingDetailView } from "@/features/bookings/booking-detail-view"
import { BASE } from "./base"

/** One booking: compare and accept quotations, pay, follow the trip, confirm delivery or cancel. */
export function CustomerBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  return <BookingDetailView id={id!} backTo={`${BASE}/bookings`} backLabel="My bookings" receiptPath={(paymentId) => `${BASE}/bookings/${id}/receipts/${paymentId}`} />
}
