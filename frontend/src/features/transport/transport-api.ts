import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api/client"
import type { BookingListItem, MaterialUnit, QuotationStatus, TripStatus, LoadType } from "@/types/domain"

export interface OpenRequest extends BookingListItem {
  loadType: LoadType | null
  weightKg: number | null
  loadingHelpers: number
  materialQuantity: string | null
  materialUnit: MaterialUnit | null
  material: { name: string } | null
  vehicleCategory: { name: string } | null
}

export interface MyQuotation {
  id: string
  amount: string
  currencyCode: string
  status: QuotationStatus
  validUntil: string
  message: string | null
  isReturnLoad: boolean
  createdAt: string
  booking: BookingListItem
  vehicle: { registrationNumber: string } | null
}

export interface TripRow {
  id: string
  status: TripStatus
  createdAt: string
  startedAt: string | null
  pickedUpAt: string | null
  deliveredAt: string | null
  vehicle: { id: string; registrationNumber: string }
  driver: { id: string; user: { fullName: string; phone: string | null } }
  booking: BookingListItem & { materialQuantity: string | null; materialUnit: MaterialUnit | null; pickupContactPhone: string | null; dropoffContactPhone: string | null; customer: { fullName: string; phone: string | null } }
}

export interface DispatchBoard {
  awaitingPayment: BookingListItem[]
  awaitingDispatch: (BookingListItem & { vehicleCategory: { id: string; name: string } | null; quotations: { vehicleId: string | null }[] })[]
  trips: TripRow[]
  availableVehicles: { id: string; registrationNumber: string; categoryId: string; capacityKg: number; assignedDriverId: string | null; category: { name: string } }[]
  availableDrivers: { id: string; user: { fullName: string } }[]
}

export const transportKeys = { requests: ["transport", "requests"], quotations: ["transport", "quotations"], dispatch: ["transport", "dispatch"] } as const

export const useOpenRequests = () =>
  useQuery({ queryKey: transportKeys.requests, queryFn: () => api<{ companyVerified: boolean; hasVerifiedVehicles: boolean; items: OpenRequest[] }>("/quotations/requests"), refetchInterval: 60_000 })
export const useMyQuotations = () => useQuery({ queryKey: transportKeys.quotations, queryFn: () => api<{ items: MyQuotation[] }>("/quotations") })
export const useDispatchBoard = () => useQuery({ queryKey: transportKeys.dispatch, queryFn: () => api<DispatchBoard>("/trips/dispatch") })
