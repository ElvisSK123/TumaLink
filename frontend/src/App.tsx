import { createBrowserRouter, RouterProvider } from "react-router"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ApiError } from "@/lib/api/client"
import { AuthProvider } from "@/auth/auth-provider"
import { RedirectIfSignedIn, RequireAuth } from "@/auth/guards"
import { ThemeProvider } from "@/components/theme/theme-provider"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { adminRoutes } from "@/dashboards/admin-founder-dashboard/routes"
import { customerRoutes } from "@/dashboards/customer-dashboard/routes"
import { driverRoutes } from "@/dashboards/driver-app/routes"
import { supplierRoutes } from "@/dashboards/material-supplier-dashboard/routes"
import { transportCompanyRoutes } from "@/dashboards/transport-company-dashboard/routes"
import { truckOwnerRoutes } from "@/dashboards/truck-owner-dashboard/routes"
import { AccountPage } from "@/pages/account-page"
import { LandingPage } from "@/pages/landing-page"
import { NotFoundPage } from "@/pages/not-found-page"
import { RegisterPage } from "@/pages/register-page"
import { SetPasswordPage } from "@/pages/set-password-page"
import { SignInPage } from "@/pages/sign-in-page"

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      // Don't retry client errors (4xx); retry network/server errors once.
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 1,
    },
  },
})

const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  { path: "/sign-in", element: <RedirectIfSignedIn><SignInPage /></RedirectIfSignedIn> },
  { path: "/register", element: <RedirectIfSignedIn><RegisterPage /></RedirectIfSignedIn> },
  { path: "/set-password", element: <SetPasswordPage /> },
  { path: "/account", element: <RequireAuth><AccountPage /></RequireAuth> },
  customerRoutes,
  transportCompanyRoutes,
  truckOwnerRoutes,
  driverRoutes,
  supplierRoutes,
  adminRoutes,
  { path: "*", element: <NotFoundPage /> },
])

export default function App() {
  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TooltipProvider delayDuration={200}>
            <RouterProvider router={router} />
            <Toaster position="bottom-right" />
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )
}
