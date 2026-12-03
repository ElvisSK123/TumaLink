import type { RouteObject } from "react-router"
import { LayoutDashboard, Route } from "lucide-react"
import { RequireAuth } from "@/auth/guards"
import { DashboardShell } from "@/components/layout/dashboard-shell"
import type { NavGroup } from "@/components/layout/nav-types"
import { DriverOverviewPage } from "./overview-page"
import { DriverTripsPage } from "./trips-page"

export const BASE = "/driver"

const nav: NavGroup[] = [
  {
    items: [
      { title: "Today", to: "", icon: LayoutDashboard },
      { title: "My trips", to: "trips", icon: Route },
    ],
  },
]

export const driverRoutes: RouteObject = {
  path: BASE,
  element: (
    <RequireAuth role="DRIVER">
      <DashboardShell basePath={BASE} title="Driver" groups={nav} />
    </RequireAuth>
  ),
  children: [
    { index: true, element: <DriverOverviewPage /> },
    { path: "trips", element: <DriverTripsPage /> },
  ],
}
