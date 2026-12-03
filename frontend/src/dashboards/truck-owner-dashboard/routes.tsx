import type { RouteObject } from "react-router"
import { Banknote, ClipboardList, Inbox, Route, IdCard, LayoutDashboard, Truck, UsersRound } from "lucide-react"
import { RequireAuth } from "@/auth/guards"
import { DashboardShell } from "@/components/layout/dashboard-shell"
import type { NavGroup } from "@/components/layout/nav-types"
import { BASE } from "./base"
import { TruckOwnerEarningsPage } from "./earnings-page"
import { TruckOwnerBookingDetailPage } from "./booking-detail-page"
import { TruckOwnerDispatchPage } from "./dispatch-page"
import { TruckOwnerQuotationsPage } from "./quotations-page"
import { TruckOwnerRequestsPage } from "./requests-page"
import { TruckOwnerBusinessPage } from "./business-details-page"
import { TruckOwnerDriversPage } from "./drivers-page"
import { TruckOwnerTrucksPage } from "./my-trucks-page"
import { TruckOwnerOverviewPage } from "./overview-page"

const nav: NavGroup[] = [
  { items: [{ title: "Overview", to: "", icon: LayoutDashboard }] },
  {
    label: "Work",
    items: [
      { title: "Booking requests", to: "requests", icon: Inbox },
      { title: "My quotations", to: "quotations", icon: ClipboardList },
      { title: "Dispatch & trips", to: "dispatch", icon: Route },
      { title: "Earnings", to: "earnings", icon: Banknote },
    ],
  },
  {
    label: "My business",
    items: [
      { title: "My trucks", to: "vehicles", icon: Truck },
      { title: "Drivers", to: "drivers", icon: UsersRound },
      { title: "Business details", to: "profile", icon: IdCard },
    ],
  },
]

/** Truck owner dashboard — /owner — role TRUCK_OWNER */
export const truckOwnerRoutes: RouteObject = {
  path: BASE,
  element: (
    <RequireAuth role="TRUCK_OWNER">
      <DashboardShell basePath={BASE} title="Truck owner" groups={nav} />
    </RequireAuth>
  ),
  children: [
    { index: true, element: <TruckOwnerOverviewPage /> },
    { path: "requests", element: <TruckOwnerRequestsPage /> },
    { path: "quotations", element: <TruckOwnerQuotationsPage /> },
    { path: "dispatch", element: <TruckOwnerDispatchPage /> },
    { path: "earnings", element: <TruckOwnerEarningsPage /> },
    { path: "bookings/:id", element: <TruckOwnerBookingDetailPage /> },
    { path: "vehicles", element: <TruckOwnerTrucksPage /> },
    { path: "drivers", element: <TruckOwnerDriversPage /> },
    { path: "profile", element: <TruckOwnerBusinessPage /> },
  ],
}
