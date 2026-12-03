import { DispatchPage } from "@/features/transport/dispatch-page"
import { BASE } from "./base"

/** Assign vehicles and drivers to won jobs and follow trips. */
export function TransportCompanyDispatchPage() {
  return <DispatchPage basePath={BASE} />
}
