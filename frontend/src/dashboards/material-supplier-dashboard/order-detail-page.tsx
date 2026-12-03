import { useParams } from "react-router"
import { BookingDetailView } from "@/features/bookings/booking-detail-view"
import { BASE } from "./base"

/** A material order: quantity, agreed material price, delivery address and trip progress. */
export function SupplierOrderDetailPage() {
  const { id } = useParams<{ id: string }>()
  return <BookingDetailView id={id!} backTo={BASE} backLabel="Overview" />
}
