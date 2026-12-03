import { useParams } from "react-router"
import { BookingDetailView } from "@/features/bookings/booking-detail-view"
import { BASE } from "./base"

/** Full booking view for administrators: all quotations, agreed price and platform commission. */
export function AdminBookingDetailPage() {
  const { id } = useParams<{ id: string }>()
  return <BookingDetailView id={id!} backTo={`${BASE}/bookings`} backLabel="All bookings" />
}
