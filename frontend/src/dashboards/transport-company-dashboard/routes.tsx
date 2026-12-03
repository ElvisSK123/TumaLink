import type { RouteObject } from "react-router"
import { Banknote, ClipboardList, Inbox, Route, Building2, LayoutDashboard, Truck, UsersRound } from "lucide-react"
import { RequireAuth } from "@/auth/guards"
import { DashboardShell } from "@/components/layout/dashboard-shell"
import type { NavGroup } from "@/components/layout/nav-types"
import { BASE } from "./base"
import { TransportCompanyEarningsPage } from "./earnings-page"
import { TransportCompanyBookingDetailPage } from "./booking-detail-page"
import { TransportCompanyDispatchPage } from "./dispatch-page"
import { TransportCompanyQuotationsPage } from "./quotations-page"
import { TransportCompanyRequestsPage } from "./requests-page"
import { TransportCompanyProfilePage } from "./company-profile-page"
import { TransportCompanyDriversPage } from "./drivers-page"
import { TransportCompanyOverviewPage } from "./overview-page"
import { TransportCompanyVehiclesPage } from "./vehicles-page"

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
    label: "Fleet",
    items: [
      { title: "Vehicles", to: "vehicles", icon: Truck },
      { title: "Drivers", to: "drivers", icon: UsersRound },
    ],
  },
  { label: "Company", items: [{ title: "Company profile", to: "profile", icon: Building2 }] },
]

/** Transport company dashboard — /company — role TRANSPORT_COMPANY_ADMIN */
export const transportCompanyRoutes: RouteObject = {
  path: BASE,
  element: (
    <RequireAuth role="TRANSPORT_COMPANY_ADMIN">
      <DashboardShell basePath={BASE} title="Transport company" groups={nav} />
    </RequireAuth>
  ),
  children: [
    { index: true, element: <TransportCompanyOverviewPage /> },
    { path: "requests", element: <TransportCompanyRequestsPage /> },
    { path: "quotations", element: <TransportCompanyQuotationsPage /> },
    { path: "dispatch", element: <TransportCompanyDispatchPage /> },
    { path: "earnings", element: <TransportCompanyEarningsPage /> },
    { path: "bookings/:id", element: <TransportCompanyBookingDetailPage /> },
    { path: "vehicles", element: <TransportCompanyVehiclesPage /> },
    { path: "drivers", element: <TransportCompanyDriversPage /> },
    { path: "profile", element: <TransportCompanyProfilePage /> },
  ],
}
