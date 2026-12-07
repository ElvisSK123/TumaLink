/** Shapes returned by the TumaLink API (backend/). Decimal amounts arrive as strings. */

export type Division = "FREIGHT" | "MATERIALS" | "MOVING"
export type VerificationStatus = "UNSUBMITTED" | "PENDING" | "VERIFIED" | "REJECTED"
export type CompanyType = "TRANSPORT_COMPANY" | "OWNER_OPERATOR" | "MATERIAL_SUPPLIER"
export type VehicleAvailability = "AVAILABLE" | "ON_TRIP" | "MAINTENANCE" | "INACTIVE"
export type DriverStatus = "AVAILABLE" | "ON_TRIP" | "OFF_DUTY"
export type MaterialUnit = "CUBIC_METRE" | "TONNE" | "TRUCKLOAD"
export type UserStatus = "ACTIVE" | "SUSPENDED" | "DEACTIVATED"
export type RoleKey = "CUSTOMER" | "TRANSPORT_COMPANY_ADMIN" | "TRUCK_OWNER" | "DRIVER" | "SUPPLIER_ADMIN" | "PLATFORM_ADMIN"
export type BookingStatus =
  | "PENDING"
  | "AWAITING_QUOTES"
  | "QUOTED"
  | "CONFIRMED"
  | "DRIVER_ASSIGNED"
  | "IN_TRANSIT"
  | "DELIVERED"
  | "COMPLETED"
  | "CANCELLED"
  | "DISPUTED"
export type TripStatus = "SCHEDULED" | "EN_ROUTE_TO_PICKUP" | "LOADING" | "IN_TRANSIT" | "DELIVERED" | "CANCELLED"

export interface SessionCompany {
  id: string
  type: CompanyType
  legalName: string
  tradingName: string | null
  verificationStatus: VerificationStatus
  memberRole: "OWNER" | "MANAGER" | "DISPATCHER"
}

export interface SessionUser {
  id: string
  fullName: string
  email: string
  phone: string | null
  locale: string
  countryCode: string
  status: UserStatus
  createdAt: string
  roles: RoleKey[]
  permissions: string[]
  companies: SessionCompany[]
  driver: { id: string; verificationStatus: VerificationStatus; status: DriverStatus; companyId: string | null } | null
}

export interface SessionResponse {
  accessToken: string
  expiresIn: number
  user: SessionUser
}

export interface Place {
  city: string | null
  addressLine: string
  countryCode: string
}

export interface BookingSummary {
  id: string
  reference: string
  division: Division
  status: BookingStatus
  createdAt: string
  scheduledFor: string | null
  agreedPrice: string | null
  currencyCode: string
  cargoDescription: string
  pickupLocation: Place
  dropoffLocation: Place
}

export interface VehicleCategory {
  id: string
  key: string
  name: string
  description: string | null
  minCapacityKg: number
  maxCapacityKg: number
  divisions: Division[]
}

export interface Material {
  id: string
  key: string
  name: string
  defaultUnit: MaterialUnit
}

export interface ReferenceData {
  countries: { code: string; name: string; currencyCode: string; timeZone: string; phonePrefix: string; isActive: boolean }[]
  vehicleCategories: VehicleCategory[]
  services: { id: string; key: string; division: Division; name: string; description: string | null }[]
  materials: Material[]
}

export interface Vehicle {
  id: string
  registrationNumber: string
  registrationCountry: string
  make: string
  model: string
  manufactureYear: number
  capacityKg: number
  volumeM3: string | null
  availability: VehicleAvailability
  verificationStatus: VerificationStatus
  verificationNote: string | null
  insuranceProvider: string | null
  insurancePolicyNumber: string | null
  insuranceExpiresAt: string | null
  transportAuthorization: string | null
  authorizationExpiresAt: string | null
  createdAt: string
  category: { id: string; key: string; name: string }
  assignedDriver: { id: string; user: { fullName: string; phone: string | null } } | null
}

export interface Driver {
  id: string
  licenceNumber: string
  licenceCategories: string[]
  licenceExpiresAt: string
  status: DriverStatus
  verificationStatus: VerificationStatus
  verificationNote: string | null
  createdAt: string
  /** passwordSetupRequired: added by the company and hasn't opened their set-password link yet */
  user: { id: string; fullName: string; email: string; phone: string | null; passwordSetupRequired?: boolean }
  assignedVehicle: { id: string; registrationNumber: string; make: string; model: string } | null
}

export interface SupplierMaterial {
  id: string
  unit: MaterialUnit
  pricePerUnit: string
  currencyCode: string
  minimumOrder: string
  isAvailable: boolean
  sourceSite: string | null
  updatedAt: string
  material: { id: string; key: string; name: string }
}

export interface Company {
  id: string
  type: CompanyType
  legalName: string
  tradingName: string | null
  registrationNumber: string | null
  countryCode: string
  phone: string
  email: string | null
  verificationStatus: VerificationStatus
  verificationNote: string | null
  verifiedAt: string | null
  createdAt: string
  memberRole: "OWNER" | "MANAGER" | "DISPATCHER"
  address: { addressLine: string; city: string | null; district: string | null } | null
}

export interface AppNotification {
  id: string
  type: string
  title: string
  body: string
  readAt: string | null
  createdAt: string
}

export interface Paged<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export type QuotationStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "WITHDRAWN" | "EXPIRED"
export type LoadType = "FULL_TRUCKLOAD" | "PARTIAL_TRUCKLOAD"

export interface PlaceDetail {
  addressLine: string
  city: string | null
  district: string | null
  countryCode: string
  /** Decimal strings; null when the address was typed rather than picked on the map */
  latitude: string | null
  longitude: string | null
}

export interface BookingListItem extends Omit<BookingSummary, "pickupLocation" | "dropoffLocation"> {
  pickupLocation: PlaceDetail
  dropoffLocation: PlaceDetail
  service: { key: string; name: string }
  _count: { quotations: number }
  customer?: { fullName: string }
}

export interface QuotationView {
  id: string
  amount: string
  currencyCode: string
  status: QuotationStatus
  validUntil: string
  message: string | null
  isReturnLoad: boolean
  createdAt: string
  companyId: string
  company: { id: string; legalName: string; tradingName: string | null; type: CompanyType; verificationStatus: VerificationStatus }
  vehicle: { registrationNumber: string; capacityKg: number; category: { name: string } } | null
}

export interface BookingDetail extends BookingListItem {
  customerId: string
  loadType: LoadType | null
  weightKg: number | null
  volumeM3: string | null
  loadingHelpers: number
  estimatedDistanceKm: string | null
  estimatedDurationMinutes: number | null
  materialQuantity: string | null
  materialUnit: MaterialUnit | null
  materialUnitPrice: string | null
  materialCost: string | null
  commissionAmount: string | null
  notes: string | null
  pickupContactPhone: string | null
  dropoffContactPhone: string | null
  confirmedAt: string | null
  paidAt: string | null
  cancelledAt: string | null
  cancellationReason: string | null
  completedAt: string | null
  vehicleCategory: { id: string; key: string; name: string } | null
  material: { id: string; name: string } | null
  supplierCompany: { id: string; legalName: string; tradingName: string | null; phone: string } | null
  customer: { id: string; fullName: string; phone: string | null }
  trip: {
    id: string
    status: TripStatus
    startedAt: string | null
    pickedUpAt: string | null
    deliveredAt: string | null
    deliveredQuantity: string | null
    vehicle: { registrationNumber: string; make: string; model: string; category: { name: string } }
    driver: { user: { fullName: string; phone: string | null } }
    events: { id: string; type: string; status: TripStatus | null; note: string | null; recordedAt: string }[]
  } | null
  quotations: QuotationView[]
  documents: { id: string; type: string; fileName: string; mimeType: string; sizeBytes: number; createdAt: string; uploadedBy: { id: string; fullName: string } }[]
  viewer: { isCustomer: boolean; isAdmin: boolean; isSupplier: boolean; isTransporter: boolean; isDriver: boolean }
}

export type PaymentMethod = "MTN_MOMO" | "AIRTEL_MONEY" | "BANK_TRANSFER" | "CARD" | "TEST"
export type PaymentState = "INITIATED" | "PENDING" | "SUCCEEDED" | "FAILED" | "CANCELLED" | "REFUNDED"

export interface PaymentView {
  id: string
  reference: string
  provider: PaymentMethod
  amount: string
  currencyCode: string
  status: PaymentState
  payerAccount: string | null
  failureReason: string | null
  providerTransactionId: string | null
  confirmedAt: string | null
  confirmationNote: string | null
  refundedAt: string | null
  createdAt: string
  bookingId: string
}

export interface BankDetails {
  bankName: string
  accountName: string
  accountNumber: string
  swift: string | null
}

export interface PaymentOptions {
  amountDue: string | null
  currencyCode: string
  payable: boolean
  paidAt: string | null
  bank: BankDetails | null
  methods: { method: PaymentMethod; label: string; sandbox: boolean }[]
  payments: PaymentView[]
}
