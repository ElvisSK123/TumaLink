import { VehiclesPage } from "@/features/fleet/vehicles-page"

/** The owner's trucks. Owners who drive can assign themselves. */
export function TruckOwnerTrucksPage() {
  return <VehiclesPage title="My trucks" description="Your trucks, their papers and who drives them. You can assign yourself if you drive." />
}
