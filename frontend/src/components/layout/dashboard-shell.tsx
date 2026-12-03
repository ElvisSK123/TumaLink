import { Outlet, useLocation } from "react-router"
import { motion } from "framer-motion"
import { Separator } from "@/components/ui/separator"
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar"
import { AppSidebar } from "./app-sidebar"
import { BackHomeButton } from "./back-home-button"
import { BrandWordmark } from "./brand-logo"
import type { NavGroup } from "./nav-types"
import { NotificationsMenu } from "./notifications-menu"
import { ThemeToggle } from "./theme-toggle"
import { UserMenu } from "./user-menu"

/** Layout shared by all six role experiences. Each experience passes its own navigation. */
export function DashboardShell({ basePath, title, groups, sidebarFooter }: { basePath: string; title: string; groups: NavGroup[]; sidebarFooter?: React.ReactNode }) {
  const { pathname } = useLocation()
  const current = groups.flatMap((g) => g.items).find((i) => (i.to ? pathname.startsWith(`${basePath}/${i.to}`) : pathname === basePath))

  return (
    <SidebarProvider>
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
        Skip to content
      </a>
      <AppSidebar basePath={basePath} groups={groups} footer={sidebarFooter} />
      <SidebarInset className="min-w-0 bg-background">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-2 border-b bg-background/85 px-3 backdrop-blur md:px-4">
          <SidebarTrigger className="-ml-1" />
          <BrandWordmark className="h-3.5 md:hidden" />
          <Separator orientation="vertical" className="mx-1 hidden h-5! md:block" />
          <p className="hidden truncate text-sm whitespace-nowrap md:block">
            <span className="text-muted-foreground">{title}</span>
            {current && <span className="text-muted-foreground"> / </span>}
            {current && <span className="font-medium text-foreground">{current.title}</span>}
          </p>
          <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
            <BackHomeButton className="max-sm:px-2 max-sm:[&>span]:sr-only" />
            <NotificationsMenu />
            <ThemeToggle />
            <UserMenu />
          </div>
        </header>
        <motion.main
          id="main"
          key={pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="flex-1 px-4 py-6 md:px-6 lg:px-8"
        >
          <div className="mx-auto max-w-[1400px]">
            <Outlet />
          </div>
        </motion.main>
      </SidebarInset>
    </SidebarProvider>
  )
}
