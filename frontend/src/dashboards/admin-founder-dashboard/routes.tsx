import type { RouteObject } from "react-router"
import { Banknote, ClipboardList, LayoutDashboard, ScrollText, ShieldCheck, Users } from "lucide-react"
import { RequireAuth } from "@/auth/guards"
import { DashboardShell } from "@/components/layout/dashboard-shell"
import type { NavGroup } from "@/components/layout/nav-types"
import { AuditLogPage } from "./audit-log-page"
import { FinancePage } from "./finance-page"
import { BASE } from "./base"
import { AdminBookingDetailPage } from "./booking-detail-page"
import { AdminBookingsPage } from "./bookings-page"
import { AdminOverviewPage } from "./overview-page"
import { UsersPage } from "./users-page"
import { VerificationsPage } from "./verifications-page"

const nav: NavGroup[] = [
  { items: [{ title: "Overview", to: "", icon: LayoutDashboard }] },
  {
    label: "Operations",
    items: [
      { title: "Bookings", to: "bookings", icon: ClipboardList },
      { title: "Finance", to: "finance", icon: Banknote },
      { title: "Verification", to: "verifications", icon: ShieldCheck },
      { title: "Users", to: "users", icon: Users },
    ],
  },
  { label: "Security", items: [{ title: "Audit log", to: "audit-log", icon: ScrollText }] },
]

export const adminRoutes: RouteObject = {
  path: BASE,
  element: (
    <RequireAuth role="PLATFORM_ADMIN">
      <DashboardShell basePath={BASE} title="Administration" groups={nav} />
    </RequireAuth>
  ),
  children: [
    { index: true, element: <AdminOverviewPage /> },
    { path: "bookings", element: <AdminBookingsPage /> },
    { path: "finance", element: <FinancePage /> },
    { path: "bookings/:id", element: <AdminBookingDetailPage /> },
    { path: "verifications", element: <VerificationsPage /> },
    { path: "users", element: <UsersPage /> },
    { path: "audit-log", element: <AuditLogPage /> },
  ],
}
