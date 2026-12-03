import type { RouteObject } from "react-router"
import { Banknote, Building2, LayoutDashboard, Tags } from "lucide-react"
import { RequireAuth } from "@/auth/guards"
import { DashboardShell } from "@/components/layout/dashboard-shell"
import type { NavGroup } from "@/components/layout/nav-types"
import { SupplierBusinessProfilePage } from "./business-profile-page"
import { BASE } from "./base"
import { SupplierEarningsPage } from "./earnings-page"
import { SupplierOrderDetailPage } from "./order-detail-page"
import { SupplierOverviewPage } from "./overview-page"
import { PriceListPage } from "./price-list-page"

const nav: NavGroup[] = [
  { items: [{ title: "Overview", to: "", icon: LayoutDashboard }] },
  {
    label: "Business",
    items: [
      { title: "Price list", to: "price-list", icon: Tags },
      { title: "Earnings", to: "earnings", icon: Banknote },
      { title: "Business profile", to: "profile", icon: Building2 },
    ],
  },
]

export const supplierRoutes: RouteObject = {
  path: BASE,
  element: (
    <RequireAuth role="SUPPLIER_ADMIN">
      <DashboardShell basePath={BASE} title="Material supplier" groups={nav} />
    </RequireAuth>
  ),
  children: [
    { index: true, element: <SupplierOverviewPage basePath={BASE} /> },
    { path: "orders/:id", element: <SupplierOrderDetailPage /> },
    { path: "price-list", element: <PriceListPage /> },
    { path: "earnings", element: <SupplierEarningsPage /> },
    { path: "profile", element: <SupplierBusinessProfilePage /> },
  ],
}
