import type { CompanyType, VerificationStatus } from "@/types/domain"

export type AnalyticsRange = "30d" | "90d" | "12m"

export interface PeriodFigures {
  bookings: number
  completedBookings: number
  cancelledBookings: number
  conversionRate: number | null
  cancellationRate: number | null
  transportValue: string
  platformRevenue: string
  activeOperators: number
}

export interface PlatformAnalytics {
  range: AnalyticsRange
  currencyCode: string
  generatedAt: string
  periodStart: string
  current: PeriodFigures
  previous: PeriodFigures
  users: { total: number; newInPeriod: number; byRole: { role: string; users: number }[] }
  companies: { type: CompanyType; verificationStatus: VerificationStatus; count: number }[]
  vehicles: Partial<Record<VerificationStatus, number>>
  drivers: Partial<Record<VerificationStatus, number>>
  monthly: { month: string; revenue: string; FREIGHT: number; MATERIALS: number; MOVING: number }[]
  routes: { origin: string; destination: string; division: string; crossBorder: boolean; bookings: number; value: string }[]
  materials: { material: string; unit: string | null; orders: number; quantity: string; value: string }[]
  attention: { pendingCompanies: number; pendingVehicles: number; pendingDrivers: number; openDisputes: number; staleRequests: number }
  recentSignups: { id: string; fullName: string; email: string; createdAt: string; roles: string[] }[]
}
