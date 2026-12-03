import { TransportOverview } from "@/features/fleet/transport-overview"
import { BASE } from "./base"

/** Owner home: earnings, trucks, drivers, trips in progress and expiring papers. */
export function TruckOwnerOverviewPage() {
  return <TransportOverview variant="owner" basePath={BASE} />
}
