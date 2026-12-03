import type { LucideIcon } from "lucide-react"

export interface NavItem {
  title: string
  /** Relative to the experience's base path; "" is the overview. */
  to: string
  icon: LucideIcon
}

export interface NavGroup {
  label?: string
  items: NavItem[]
}
