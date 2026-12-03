import { useParams } from "react-router"
import { ReceiptView } from "@/features/payments/receipt-view"
import { BASE } from "./base"

/** Printable payment receipt. */
export function CustomerReceiptPage() {
  const { id, paymentId } = useParams<{ id: string; paymentId: string }>()
  return <ReceiptView paymentId={paymentId!} backTo={`${BASE}/bookings/${id}`} />
}
