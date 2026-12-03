import { TransportOverview } from "@/features/fleet/transport-overview"
import { BASE } from "./base"

/** Company home: earnings, fleet, drivers, trips in progress and expiring papers. */
export function TransportCompanyOverviewPage() {
  return <TransportOverview variant="company" basePath={BASE} />
}
