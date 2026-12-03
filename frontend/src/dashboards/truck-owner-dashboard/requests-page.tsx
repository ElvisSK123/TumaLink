import { RequestsPage } from "@/features/transport/requests-page"
import { BASE } from "./base"

/** Open booking requests matching your verified vehicles; send quotations. */
export function TruckOwnerRequestsPage() {
  return <RequestsPage basePath={BASE} />
}
