import { Link, useNavigate } from "react-router"
import { ArrowLeftRight, ChevronsUpDown, Globe, LogOut, UserRound } from "lucide-react"
import { useAuth } from "@/auth/auth-provider"
import { experiencesFor } from "@/auth/experiences"
import { roleLabel } from "@/lib/format"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar"

/** Account menu at the bottom of the dashboard sidebar. */
export function UserMenu() {
  const { user, signOut } = useAuth()
  const { isMobile, setOpenMobile } = useSidebar()
  const navigate = useNavigate()
  if (!user) return null
  const initials = user.fullName
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()
  const experiences = experiencesFor(user)

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" tooltip={user.fullName} aria-label="Account menu" className="data-[state=open]:bg-sidebar-accent">
              <Avatar className="size-8 rounded-lg">
                <AvatarFallback className="rounded-lg bg-primary/10 text-xs font-semibold text-primary">{initials}</AvatarFallback>
              </Avatar>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate text-sm font-medium">{user.fullName}</span>
                <span className="truncate text-xs text-muted-foreground">{user.email}</span>
              </span>
              <ChevronsUpDown className="ml-auto size-4 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side={isMobile ? "top" : "right"} align="end" sideOffset={8} className="w-64" onClick={() => isMobile && setOpenMobile(false)}>
            <DropdownMenuLabel className="font-normal">
              <p className="text-sm font-medium text-foreground">{user.fullName}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
              <p className="mt-1 text-xs text-muted-foreground">{user.roles.map((r) => roleLabel[r]).join(" · ")}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {experiences.length > 1 && (
              <>
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Switch to</DropdownMenuLabel>
                {experiences.map((e) => (
                  <DropdownMenuItem key={e.key} asChild>
                    <Link to={e.path}>
                      <ArrowLeftRight />
                      {e.label}
                    </Link>
                  </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
              </>
            )}
            <DropdownMenuItem asChild>
              <Link to="/account">
                <UserRound />
                Account settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/">
                <Globe />
                TumaLink home page
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={async () => {
                await signOut()
                navigate("/sign-in", { replace: true })
              }}
            >
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
