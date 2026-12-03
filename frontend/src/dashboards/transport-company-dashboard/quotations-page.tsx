import { QuotationsPage } from "@/features/transport/quotations-page"
import { BASE } from "./base"

/** Quotations you've sent: waiting, won, not chosen, withdrawn or expired. */
export function TransportCompanyQuotationsPage() {
  return <QuotationsPage basePath={BASE} />
}
