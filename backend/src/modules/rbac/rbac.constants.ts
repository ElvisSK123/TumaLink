/** Single source of truth for roles and permissions. Seeded into the database by prisma/seed.ts. */
export const PERMISSIONS = {
  "profile:manage": "View and edit your own profile",
  "bookings:create": "Request transport and material deliveries",
  "bookings:read-own": "See your own bookings",
  "company:manage": "Edit your company's details",
  "vehicles:manage": "Register and manage your company's vehicles",
  "drivers:manage": "Link and manage your company's drivers",
  "quotations:submit": "Quote on open booking requests",
  "trips:dispatch": "Assign a vehicle and driver to won bookings",
  "trips:operate": "Update the status of trips assigned to you",
  "driver:self": "Manage your own driver profile and availability",
  "materials:manage": "Manage your material catalogue and prices",
  "earnings:view": "See your earnings, payouts and balance",
  "admin:users": "View and manage all user accounts",
  "admin:verify": "Approve or reject companies, vehicles and drivers",
  "admin:analytics": "View platform-wide business analytics",
  "admin:audit": "Read the audit log",
  "admin:bookings": "See and manage every booking on the platform",
  "admin:finance": "Confirm bank transfers, record refunds and payouts",
} as const

export type PermissionKey = keyof typeof PERMISSIONS

export const ROLES = {
  CUSTOMER: {
    name: "Customer",
    permissions: ["profile:manage", "bookings:create", "bookings:read-own"],
  },
  TRANSPORT_COMPANY_ADMIN: {
    name: "Transport company administrator",
    permissions: ["profile:manage", "company:manage", "vehicles:manage", "drivers:manage", "quotations:submit", "trips:dispatch", "earnings:view"],
  },
  TRUCK_OWNER: {
    name: "Truck owner",
    permissions: ["profile:manage", "company:manage", "vehicles:manage", "drivers:manage", "quotations:submit", "trips:dispatch", "earnings:view"],
  },
  DRIVER: {
    name: "Driver",
    permissions: ["profile:manage", "driver:self", "trips:operate"],
  },
  SUPPLIER_ADMIN: {
    name: "Material supplier administrator",
    permissions: ["profile:manage", "company:manage", "materials:manage", "earnings:view"],
  },
  PLATFORM_ADMIN: {
    name: "Platform administrator",
    permissions: Object.keys(PERMISSIONS) as PermissionKey[],
  },
} satisfies Record<string, { name: string; permissions: PermissionKey[] }>

export type RoleKey = keyof typeof ROLES
export const ROLE_KEYS = Object.keys(ROLES) as RoleKey[]
