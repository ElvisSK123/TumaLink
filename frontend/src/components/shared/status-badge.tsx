import type { BookingStatus, DriverStatus, TripStatus, UserStatus, VehicleAvailability, VerificationStatus } from "@/types/domain"
import { availabilityLabel, bookingStatusLabel, driverStatusLabel, tripStatusLabel, verificationLabel } from "@/lib/format"
import { cn } from "@/lib/utils"

export type Tone = "neutral" | "info" | "success" | "warning" | "danger"

const tones: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground",
  info: "bg-info-soft text-primary",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-destructive",
}

export function Pill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-xs font-medium whitespace-nowrap", tones[tone], className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current opacity-80" />
      {children}
    </span>
  )
}

const bookingTone: Record<BookingStatus, Tone> = {
  PENDING: "neutral",
  AWAITING_QUOTES: "warning",
  QUOTED: "info",
  CONFIRMED: "info",
  DRIVER_ASSIGNED: "info",
  IN_TRANSIT: "info",
  DELIVERED: "success",
  COMPLETED: "success",
  CANCELLED: "neutral",
  DISPUTED: "danger",
}
export const BookingStatusBadge = ({ status }: { status: BookingStatus }) => <Pill tone={bookingTone[status]}>{bookingStatusLabel[status]}</Pill>

const tripTone: Record<TripStatus, Tone> = {
  SCHEDULED: "neutral",
  EN_ROUTE_TO_PICKUP: "info",
  LOADING: "info",
  IN_TRANSIT: "info",
  DELIVERED: "success",
  CANCELLED: "neutral",
}
export const TripStatusBadge = ({ status }: { status: TripStatus }) => <Pill tone={tripTone[status]}>{tripStatusLabel[status]}</Pill>

const verificationTone: Record<VerificationStatus, Tone> = { UNSUBMITTED: "neutral", PENDING: "warning", VERIFIED: "success", REJECTED: "danger" }
export const VerificationBadge = ({ status }: { status: VerificationStatus }) => <Pill tone={verificationTone[status]}>{verificationLabel[status]}</Pill>

const availabilityTone: Record<VehicleAvailability, Tone> = { AVAILABLE: "success", ON_TRIP: "info", MAINTENANCE: "warning", INACTIVE: "neutral" }
export const AvailabilityBadge = ({ status }: { status: VehicleAvailability }) => <Pill tone={availabilityTone[status]}>{availabilityLabel[status]}</Pill>

const driverTone: Record<DriverStatus, Tone> = { AVAILABLE: "success", ON_TRIP: "info", OFF_DUTY: "neutral" }
export const DriverStatusBadge = ({ status }: { status: DriverStatus }) => <Pill tone={driverTone[status]}>{driverStatusLabel[status]}</Pill>

const userTone: Record<UserStatus, Tone> = { ACTIVE: "success", SUSPENDED: "warning", DEACTIVATED: "neutral" }
export const UserStatusBadge = ({ status }: { status: UserStatus }) => (
  <Pill tone={userTone[status]}>{status === "ACTIVE" ? "Active" : status === "SUSPENDED" ? "Suspended" : "Deactivated"}</Pill>
)

const paymentTone: Record<"INITIATED" | "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "REFUNDED", Tone> = {
  INITIATED: "neutral",
  PENDING: "warning",
  SUCCEEDED: "success",
  FAILED: "danger",
  CANCELLED: "neutral",
  REFUNDED: "info",
}
const paymentText = { INITIATED: "Starting", PENDING: "Waiting for confirmation", SUCCEEDED: "Paid", FAILED: "Failed", CANCELLED: "Cancelled", REFUNDED: "Refunded" } as const
export const PaymentStatusBadge = ({ status }: { status: keyof typeof paymentText }) => <Pill tone={paymentTone[status]}>{paymentText[status]}</Pill>
