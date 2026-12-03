import type { RoleKey, SessionUser } from "@/types/domain"

/** The six role experiences and the URL each lives under. Order = priority when a user has several. */
export const EXPERIENCES = [
  { key: "admin", role: "PLATFORM_ADMIN", path: "/admin", label: "Administration" },
  { key: "transport-company", role: "TRANSPORT_COMPANY_ADMIN", path: "/company", label: "Transport company" },
  { key: "truck-owner", role: "TRUCK_OWNER", path: "/owner", label: "Truck owner" },
  { key: "supplier", role: "SUPPLIER_ADMIN", path: "/supplier", label: "Material supplier" },
  { key: "driver", role: "DRIVER", path: "/driver", label: "Driver" },
  { key: "customer", role: "CUSTOMER", path: "/customer", label: "Customer" },
] as const satisfies readonly { key: string; role: RoleKey; path: string; label: string }[]

export type ExperienceKey = (typeof EXPERIENCES)[number]["key"]

export const experiencesFor = (user: SessionUser) => EXPERIENCES.filter((e) => user.roles.includes(e.role))

export function homePathFor(user: SessionUser) {
  return experiencesFor(user)[0]?.path ?? "/account"
}
