import type {
  BookingStatus,
  CompanyType,
  Division,
  DriverStatus,
  MaterialUnit,
  RoleKey,
  TripStatus,
  VehicleAvailability,
  VerificationStatus,
} from "@/types/domain"

const integer = new Intl.NumberFormat("en", { maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 })
const percent = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 })
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" })
const dateTimeFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })

/** Money arrives from the API as a decimal string; it's only converted to a number for display. */
export function formatMoney(amount: string | number | null | undefined, currency = "RWF") {
  if (amount == null) return "—"
  const n = typeof amount === "string" ? Number(amount) : amount
  const digits = currency === "RWF" || currency === "UGX" || currency === "BIF" ? 0 : 2
  return `${currency} ${new Intl.NumberFormat("en", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)}`
}
export const formatMoneyCompact = (amount: string | number, currency = "RWF") => `${currency} ${compact.format(Number(amount))}`
export const formatInt = (n: number) => integer.format(n)
export const formatCompact = (n: number) => compact.format(n)
export const formatPercent = (n: number | null) => (n == null ? "—" : percent.format(n))
export const formatDate = (d: string | Date | null) => (d ? dateFmt.format(new Date(d)) : "—")
export const formatDateTime = (d: string | Date | null) => (d ? dateTimeFmt.format(new Date(d)) : "—")
export const formatKg = (kg: number) => (kg >= 1000 ? `${new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(kg / 1000)} t` : `${integer.format(kg)} kg`)

export const divisionLabel: Record<Division, string> = {
  FREIGHT: "TumaLink Freight",
  MATERIALS: "TumaLink Materials",
  MOVING: "TumaLink Moving",
}

export const bookingStatusLabel: Record<BookingStatus, string> = {
  PENDING: "Pending",
  AWAITING_QUOTES: "Awaiting quotations",
  QUOTED: "Quoted",
  CONFIRMED: "Confirmed",
  DRIVER_ASSIGNED: "Driver assigned",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  DISPUTED: "Disputed",
}

export const tripStatusLabel: Record<TripStatus, string> = {
  SCHEDULED: "Scheduled",
  EN_ROUTE_TO_PICKUP: "Heading to pickup",
  LOADING: "Loading",
  IN_TRANSIT: "In transit",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
}

export const verificationLabel: Record<VerificationStatus, string> = {
  UNSUBMITTED: "Not submitted",
  PENDING: "Pending review",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
}

export const availabilityLabel: Record<VehicleAvailability, string> = {
  AVAILABLE: "Available",
  ON_TRIP: "On a trip",
  MAINTENANCE: "Maintenance",
  INACTIVE: "Inactive",
}

export const driverStatusLabel: Record<DriverStatus, string> = {
  AVAILABLE: "Available",
  ON_TRIP: "On a trip",
  OFF_DUTY: "Off duty",
}

export const unitLabel: Record<MaterialUnit, string> = {
  CUBIC_METRE: "m³",
  TONNE: "tonne",
  TRUCKLOAD: "truckload",
}

export const companyTypeLabel: Record<CompanyType, string> = {
  TRANSPORT_COMPANY: "Transport company",
  OWNER_OPERATOR: "Truck owner",
  MATERIAL_SUPPLIER: "Material supplier",
}

export const roleLabel: Record<RoleKey, string> = {
  CUSTOMER: "Customer",
  TRANSPORT_COMPANY_ADMIN: "Transport company",
  TRUCK_OWNER: "Truck owner",
  DRIVER: "Driver",
  SUPPLIER_ADMIN: "Material supplier",
  PLATFORM_ADMIN: "Administrator",
}

export const placeLabel = (p: { city: string | null; addressLine: string }) => p.city ?? p.addressLine

export const paymentMethodLabel: Record<"MTN_MOMO" | "AIRTEL_MONEY" | "BANK_TRANSFER" | "CARD" | "TEST", string> = {
  MTN_MOMO: "MTN Mobile Money",
  AIRTEL_MONEY: "Airtel Money",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  TEST: "Test payment (no real money)",
}

export const paymentStatusLabel: Record<"INITIATED" | "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "REFUNDED", string> = {
  INITIATED: "Starting",
  PENDING: "Waiting for confirmation",
  SUCCEEDED: "Paid",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
}
