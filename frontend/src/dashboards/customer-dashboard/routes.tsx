import type { RouteObject } from "react-router"
import { ClipboardList, LayoutDashboard, Plus } from "lucide-react"
import { RequireAuth } from "@/auth/guards"
import { DashboardShell } from "@/components/layout/dashboard-shell"
import type { NavGroup } from "@/components/layout/nav-types"
import { BASE } from "./base"
import { CustomerBookingDetailPage } from "./booking-detail-page"
import { CustomerBookingsPage } from "./bookings-page"
import { CustomerNewBookingPage } from "./new-booking-page"
import { CustomerOverviewPage } from "./overview-page"
import { CustomerReceiptPage } from "./receipt-page"

const nav: NavGroup[] = [
  { items: [{ title: "Overview", to: "", icon: LayoutDashboard }] },
  {
    label: "Bookings",
    items: [
      { title: "New booking", to: "new", icon: Plus },
      { title: "My bookings", to: "bookings", icon: ClipboardList },
    ],
  },
]

/** Customer dashboard — /customer — role CUSTOMER */
export const customerRoutes: RouteObject = {
  path: BASE,
  element: (
    <RequireAuth role="CUSTOMER">
      <DashboardShell basePath={BASE} title="Customer" groups={nav} />
    </RequireAuth>
  ),
  children: [
    { index: true, element: <CustomerOverviewPage /> },
    { path: "new", element: <CustomerNewBookingPage /> },
    { path: "bookings", element: <CustomerBookingsPage /> },
    { path: "bookings/:id", element: <CustomerBookingDetailPage /> },
    { path: "bookings/:id/receipts/:paymentId", element: <CustomerReceiptPage /> },
  ],
}
