import { NavLink, useLocation } from "react-router"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"
import { BrandMark, BrandWordmark } from "./brand-logo"
import type { NavGroup } from "./nav-types"

export function AppSidebar({ basePath, groups, footer }: { basePath: string; groups: NavGroup[]; footer?: React.ReactNode }) {
  const { pathname } = useLocation()
  const { setOpenMobile, isMobile } = useSidebar()
  const href = (to: string) => (to ? `${basePath}/${to}` : basePath)

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-14 justify-center border-b border-sidebar-border px-3">
        <NavLink to={basePath} className="flex items-center rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" aria-label="TumaLink home">
          <BrandWordmark className="h-[18px] group-data-[collapsible=icon]:hidden" />
          <BrandMark className="hidden h-6 group-data-[collapsible=icon]:inline-flex" />
        </NavLink>
      </SidebarHeader>
      <SidebarContent className="gap-0 py-1">
        {groups.map((group, gi) => (
          <SidebarGroup key={group.label ?? gi} className="py-1.5">
            {group.label && <SidebarGroupLabel>{group.label}</SidebarGroupLabel>}
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const target = href(item.to)
                  const active = item.to ? pathname === target || pathname.startsWith(`${target}/`) : pathname === target
                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.title}>
                        <NavLink to={target} end={!item.to} onClick={() => isMobile && setOpenMobile(false)}>
                          <item.icon />
                          <span>{item.title}</span>
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  )
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
      {footer && <SidebarFooter className="border-t border-sidebar-border p-3 group-data-[collapsible=icon]:hidden">{footer}</SidebarFooter>}
      <SidebarRail />
    </Sidebar>
  )
}
