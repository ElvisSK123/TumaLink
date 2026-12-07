/** OpenAPI 3.1 description of the v1 API, served at /api/docs. Keep in step with the routes. */
const bearer = [{ bearerAuth: [] }]
const json = (schema: object) => ({ "application/json": { schema } })
const ok = (description = "OK") => ({ description })
const errors = {
  "400": { description: "Validation failed", content: json({ $ref: "#/components/schemas/Error" }) },
  "401": { description: "Not signed in or session expired", content: json({ $ref: "#/components/schemas/Error" }) },
  "403": { description: "Missing permission", content: json({ $ref: "#/components/schemas/Error" }) },
}
const op = (tag: string, summary: string, extra: object = {}, secured = true) => ({
  tags: [tag],
  summary,
  ...(secured ? { security: bearer } : {}),
  responses: { "200": ok(), ...errors },
  ...extra,
})
const body = (properties: object, required: string[] = []) => ({
  requestBody: { required: true, content: json({ type: "object", properties, required }) },
})
const idParam = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }

export const openApiDocument = {
  openapi: "3.1.0",
  info: {
    title: "TumaLink API",
    version: "0.7.0",
    description:
      "Transport & logistics platform API. Authenticate with POST /api/v1/auth/login; send the access token as `Authorization: Bearer`. The refresh token is an httpOnly cookie scoped to /api/v1/auth. Live tracking: Socket.IO at /socket.io with auth.token = access token; events trip:watch, fleet:watch, location:update → trip:location, trip:status.",
  },
  servers: [{ url: "/api/v1" }],
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    schemas: {
      Error: {
        type: "object",
        properties: {
          error: {
            type: "object",
            properties: { code: { type: "string" }, message: { type: "string" }, details: {} },
          },
        },
      },
    },
  },
  paths: {
    "/auth/register": {
      post: op("Auth", "Create an account (customer, transport company, truck owner, supplier or driver)", body({
        accountType: { enum: ["CUSTOMER", "TRANSPORT_COMPANY", "TRUCK_OWNER", "SUPPLIER"], description: "Drivers can't sign up; their company adds them (POST /drivers)." },
        fullName: { type: "string" },
        email: { type: "string", format: "email" },
        phone: { type: "string", example: "+250788123456" },
        password: { type: "string", minLength: 10 },
        company: { type: "object", description: "TRANSPORT_COMPANY and SUPPLIER: legalName, registrationNumber, phone, email?, city" },
        business: { type: "object", description: "TRUCK_OWNER: tradingName?, registrationNumber?, city" },
        driver: { type: "object", description: "DRIVER (required) or TRUCK_OWNER (optional): licenceNumber, licenceCategories[], licenceExpiresAt, nationalIdNumber?" },
      }, ["accountType", "fullName", "email", "phone", "password"]), false),
    },
    "/auth/password-setup/check": { post: op("Auth", "Check a one-time set-password link and see who it's for", body({ token: { type: "string" } }, ["token"]), false) },
    "/auth/password-setup": { post: op("Auth", "Choose a password from a one-time link (drivers added by their company) and sign in", body({ token: { type: "string" }, password: { type: "string" } }, ["token", "password"]), false) },
    "/auth/login": { post: op("Auth", "Sign in", body({ email: { type: "string" }, password: { type: "string" } }, ["email", "password"]), false) },
    "/auth/refresh": { post: op("Auth", "Rotate the refresh cookie and get a new access token", {}, false) },
    "/auth/logout": { post: op("Auth", "Sign out (revokes the refresh token family)", {}, false) },
    "/auth/me": { get: op("Auth", "Current user, roles, permissions, companies") },
    "/reference": { get: op("Reference", "Countries, vehicle categories, services and materials", {}, false) },
    "/users/me": { patch: op("Users", "Update your name, phone or language", body({ fullName: { type: "string" }, phone: { type: "string" }, locale: { enum: ["en", "fr", "rw", "sw"] } })) },
    "/users/me/notification-settings": {
      get: op("Users", "Your email/SMS notification switches, whether each channel is set up, and your 10 most recent messages"),
      patch: op("Users", "Turn email or SMS notifications on or off", body({ email: { type: "boolean" }, sms: { type: "boolean" } })),
    },
    "/companies/mine": { get: op("Companies", "Companies you belong to") },
    "/companies/{companyId}": {
      patch: op("Companies", "Update company contact details", {
        parameters: [{ name: "companyId", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
        ...body({ tradingName: { type: "string" }, phone: { type: "string" }, email: { type: "string" }, city: { type: "string" }, district: { type: "string" }, addressLine: { type: "string" } }),
      }),
    },
    "/vehicles": {
      get: op("Vehicles", "Your company's vehicles"),
      post: op("Vehicles", "Register a vehicle (starts as pending verification)", body({
        categoryId: { type: "string", format: "uuid" }, registrationNumber: { type: "string", example: "RAD 123 A" }, make: { type: "string" }, model: { type: "string" },
        manufactureYear: { type: "integer" }, capacityKg: { type: "integer" }, volumeM3: { type: "number" }, insuranceProvider: { type: "string" },
        insurancePolicyNumber: { type: "string" }, insuranceExpiresAt: { type: "string", format: "date" }, transportAuthorization: { type: "string" }, authorizationExpiresAt: { type: "string", format: "date" },
      }, ["categoryId", "registrationNumber", "make", "model", "manufactureYear", "capacityKg"])),
    },
    "/vehicles/{id}": { patch: op("Vehicles", "Edit a vehicle (changing key details sends it back to verification)", { parameters: [idParam] }) },
    "/vehicles/{id}/availability": { patch: op("Vehicles", "Set availability", { parameters: [idParam], ...body({ availability: { enum: ["AVAILABLE", "MAINTENANCE", "INACTIVE"] } }, ["availability"]) }) },
    "/vehicles/{id}/driver": { put: op("Vehicles", "Assign or clear the driver", { parameters: [idParam], ...body({ driverId: { type: ["string", "null"], format: "uuid" } }, ["driverId"]) }) },
    "/drivers": {
      get: op("Drivers", "Your company's drivers"),
      post: op("Drivers", "Add a new driver: creates their account and returns a one-time set-password link (7 days) to send them", body({
        fullName: { type: "string" }, email: { type: "string" }, phone: { type: "string", example: "+250788123456" }, licenceNumber: { type: "string" },
        licenceCategories: { type: "array", items: { type: "string" }, example: ["C", "CE"] }, licenceExpiresAt: { type: "string", format: "date" },
      }, ["fullName", "email", "phone", "licenceNumber", "licenceCategories", "licenceExpiresAt"])),
    },
    "/drivers/link": { post: op("Drivers", "Add a driver who already has a TumaLink driver account (and no company) by email", body({ email: { type: "string" } }, ["email"])) },
    "/drivers/{id}/setup-link": { post: op("Drivers", "New one-time set-password link for a driver who hasn't set a password yet (old links stop working)", { parameters: [idParam] }) },
    "/drivers/{id}/link": { delete: op("Drivers", "Remove a driver from your company", { parameters: [idParam] }) },
    "/drivers/me": { get: op("Drivers", "Your driver profile") },
    "/drivers/me/status": { patch: op("Drivers", "Go available or off duty", body({ status: { enum: ["AVAILABLE", "OFF_DUTY"] } }, ["status"])) },
    "/drivers/me/licence": { patch: op("Drivers", "Update licence details (requires re-verification)") },
    "/supplier/materials": {
      get: op("Supplier", "Your material price list"),
      post: op("Supplier", "Add a material to your price list", body({ materialId: { type: "string" }, unit: { enum: ["CUBIC_METRE", "TONNE", "TRUCKLOAD"] }, pricePerUnit: { type: "string", example: "18000" }, minimumOrder: { type: "string" }, isAvailable: { type: "boolean" }, sourceSite: { type: "string" } }, ["materialId", "unit", "pricePerUnit"])),
    },
    "/supplier/materials/{id}": {
      patch: op("Supplier", "Update price, minimum order or availability", { parameters: [idParam] }),
      delete: op("Supplier", "Remove from price list", { parameters: [idParam] }),
    },
    "/bookings": {
      get: op("Bookings", "Your bookings (customer)", { parameters: ["status", "division", "search", "page", "pageSize"].map((name) => ({ name, in: "query", schema: { type: "string" } })) }),
      post: op("Bookings", "Request transport. Body depends on division: FREIGHT (pickup, cargoDescription, weightKg, loadType, vehicleCategoryId), MATERIALS (supplierMaterialId + quantity, or materialId + quantity + unit + pickup), MOVING (pickup, cargoDescription, vehicleCategoryId, loadingHelpers). All need serviceKey and dropoff.", body({
        division: { enum: ["FREIGHT", "MATERIALS", "MOVING"] }, serviceKey: { type: "string", example: "FREIGHT_FTL" },
        pickup: { type: "object", properties: { addressLine: { type: "string" }, city: { type: "string" }, district: { type: "string" }, countryCode: { type: "string", example: "RW" } } },
        dropoff: { type: "object" }, scheduledFor: { type: "string", format: "date-time" }, notes: { type: "string" },
        pickupContactPhone: { type: "string" }, dropoffContactPhone: { type: "string" },
      }, ["division", "serviceKey", "dropoff"])),
    },
    "/bookings/{id}": { get: op("Bookings", "Booking detail. Customers and admins see all quotations; transporters only theirs, and contact details only after acceptance.", { parameters: [idParam] }) },
    "/bookings/{id}/cancel": { post: op("Bookings", "Cancel (before a driver is assigned)", { parameters: [idParam], ...body({ reason: { type: "string" } }, ["reason"]) }) },
    "/bookings/{id}/confirm-delivery": { post: op("Bookings", "Customer confirms delivery; booking becomes COMPLETED", { parameters: [idParam] }) },
    "/bookings/{id}/quotations/{quotationId}/accept": { post: op("Bookings", "Accept a quotation: price agreed, commission calculated, other quotes declined", { parameters: [idParam, { name: "quotationId", in: "path", required: true, schema: { type: "string", format: "uuid" } }] }) },
    "/bookings/{id}/quotations/{quotationId}/reject": { post: op("Bookings", "Decline a quotation", { parameters: [idParam, { name: "quotationId", in: "path", required: true, schema: { type: "string", format: "uuid" } }] }) },
    "/material-offers": { get: op("Bookings", "Verified suppliers selling a material, cheapest first", { parameters: [{ name: "materialId", in: "query", required: true, schema: { type: "string", format: "uuid" } }] }) },
    "/quotations/requests": { get: op("Quotations", "Open requests matching your verified vehicle types") },
    "/quotations": {
      get: op("Quotations", "Quotations your business has sent"),
      post: op("Quotations", "Send a quotation (verified businesses only)", body({ bookingId: { type: "string", format: "uuid" }, amount: { type: "string", example: "450000" }, validUntil: { type: "string", format: "date-time" }, vehicleId: { type: "string", format: "uuid" }, message: { type: "string" }, isReturnLoad: { type: "boolean" } }, ["bookingId", "amount", "validUntil"])),
    },
    "/quotations/{id}/withdraw": { post: op("Quotations", "Withdraw a pending quotation", { parameters: [idParam] }) },
    "/trips/dispatch": {
      get: op("Trips", "Won bookings awaiting dispatch, trips, and free vehicles/drivers"),
      post: op("Trips", "Assign a vehicle and driver to a won booking", body({ bookingId: { type: "string", format: "uuid" }, vehicleId: { type: "string", format: "uuid" }, driverId: { type: "string", format: "uuid" } }, ["bookingId", "vehicleId", "driverId"])),
    },
    "/trips/mine": { get: op("Trips", "Driver: my trips with the next allowed step") },
    "/trips/{id}/progress": { post: op("Trips", "Driver: move the trip one step (EN_ROUTE_TO_PICKUP → LOADING → IN_TRANSIT → DELIVERED)", { parameters: [idParam], ...body({ status: { enum: ["EN_ROUTE_TO_PICKUP", "LOADING", "IN_TRANSIT", "DELIVERED"] }, note: { type: "string" }, deliveredQuantity: { type: "string" } }, ["status"]) }) },
    "/maps/status": { get: op("Maps", "Whether address search/routes are configured", {}, false) },
    "/maps/search": { get: op("Maps", "Search addresses and places (Rwanda by default)", { parameters: [{ name: "q", in: "query", required: true, schema: { type: "string" } }, { name: "countries", in: "query", schema: { type: "string", example: "RW,UG" } }, { name: "lat", in: "query", schema: { type: "number" } }, { name: "lng", in: "query", schema: { type: "number" } }] }) },
    "/maps/reverse": { get: op("Maps", "Address at a point", { parameters: ["lat", "lng"].map((name) => ({ name, in: "query", required: true, schema: { type: "number" } })) }) },
    "/maps/route": { get: op("Maps", "Driving distance, time and route line", { parameters: ["fromLat", "fromLng", "toLat", "toLng"].map((name) => ({ name, in: "query", required: true, schema: { type: "number" } })) }) },
    "/trips/{id}/track": { get: op("Tracking", "Recorded path, latest position and ETA (people involved in the trip only)", { parameters: [idParam] }) },
    "/trips/{id}/location": { post: op("Tracking", "Driver: send a GPS position (REST fallback; Socket.IO event location:update is preferred)", { parameters: [idParam], ...body({ lat: { type: "number" }, lng: { type: "number" }, accuracyMeters: { type: "number" }, speedKph: { type: "number" }, heading: { type: "number" } }, ["lat", "lng"]) }) },
    "/trips/fleet/live": { get: op("Tracking", "Fleet managers: last position of every active trip") },
    "/payments/options": { get: op("Payments", "Amount due and available payment methods for a booking", { parameters: [{ name: "bookingId", in: "query", required: true, schema: { type: "string", format: "uuid" } }] }) },
    "/payments": { post: op("Payments", "Start a payment (MTN MoMo prompts the phone; bank transfer returns account details and a reference). Paid only after the provider/finance confirms.", body({ bookingId: { type: "string", format: "uuid" }, method: { enum: ["MTN_MOMO", "AIRTEL_MONEY", "BANK_TRANSFER", "TEST"], description: "TEST only when PAYMENTS_TEST_MODE is on (development)" }, phone: { type: "string", example: "+250788123456" } }, ["bookingId", "method"])) },
    "/payments/{id}": { get: op("Payments", "Payment / receipt. ?refresh=1 re-checks the status with the provider.", { parameters: [idParam, { name: "refresh", in: "query", schema: { enum: ["1"] } }] }) },
    "/payments/{id}/cancel": { post: op("Payments", "Cancel a pending bank-transfer instruction", { parameters: [idParam] }) },
    "/payments/callbacks/mtn": { post: op("Payments", "MTN MoMo callback (public). Only identifies the payment; status is re-fetched from MTN.", {}, false) },
    "/payments/earnings": { get: op("Payments", "Transporter/supplier earnings, payouts and balance") },
    "/admin/finance/summary": { get: op("Finance", "Collected, revenue, owed to partners, pending bank transfers, refunds due, balances") },
    "/admin/finance/payments": { get: op("Finance", "All payments") },
    "/admin/finance/payments/{id}/confirm-bank": { post: op("Finance", "Confirm a bank transfer seen on the statement (amount must match)", { parameters: [idParam], ...body({ bankReference: { type: "string" }, amountReceived: { type: "string" }, note: { type: "string" } }, ["bankReference", "amountReceived"]) }) },
    "/admin/finance/payments/{id}/reject-bank": { post: op("Finance", "Reject a bank transfer that never arrived", { parameters: [idParam], ...body({ reason: { type: "string" } }, ["reason"]) }) },
    "/admin/finance/payments/{id}/refund": { post: op("Finance", "Record a refund already sent (cancelled bookings)", { parameters: [idParam], ...body({ method: { enum: ["MTN_MOMO", "AIRTEL_MONEY", "BANK_TRANSFER"] }, externalReference: { type: "string" } }, ["method", "externalReference"]) }) },
    "/admin/finance/payouts": { post: op("Finance", "Record a payout already sent to a partner (≤ balance owed)", body({ companyId: { type: "string", format: "uuid" }, amount: { type: "string" }, method: { enum: ["MTN_MOMO", "AIRTEL_MONEY", "BANK_TRANSFER"] }, externalReference: { type: "string" } }, ["companyId", "amount", "method", "externalReference"])) },
    "/documents": {
      get: op("Documents", "Documents on a record", { parameters: [{ name: "kind", in: "query", required: true, schema: { enum: ["company", "vehicle", "driver", "booking", "trip"] } }, { name: "id", in: "query", required: true, schema: { type: "string", format: "uuid" } }] }),
      post: op("Documents", "Upload one file (multipart/form-data: file, targetKind, targetId, type, expiresAt?). PDF/JPEG/PNG/WebP up to 10 MB.", { requestBody: { required: true, content: { "multipart/form-data": { schema: { type: "object", properties: { file: { type: "string", format: "binary" }, targetKind: { enum: ["company", "vehicle", "driver", "booking", "trip"] }, targetId: { type: "string", format: "uuid" }, type: { type: "string", example: "VEHICLE_INSURANCE" }, expiresAt: { type: "string", format: "date" } }, required: ["file", "targetKind", "targetId", "type"] } } } } }),
    },
    "/documents/requirements": { get: op("Documents", "Allowed and required document types per record") },
    "/documents/{id}/file": { get: op("Documents", "Open the file (streamed after a permission check, or redirect to a 5-minute link)", { parameters: [idParam] }) },
    "/documents/{id}": { delete: op("Documents", "Delete your own pending document (and trip/booking photos)", { parameters: [idParam] }) },
    "/documents/{id}/review": { post: op("Documents", "Admin: accept or reject a document", { parameters: [idParam], ...body({ decision: { enum: ["APPROVED", "REJECTED"] }, note: { type: "string" } }, ["decision"]) }) },
    "/admin/bookings": { get: op("Admin", "All bookings", { parameters: ["status", "division", "search", "page", "pageSize"].map((name) => ({ name, in: "query", schema: { type: "string" } })) }) },
    "/notifications": { get: op("Notifications", "Your latest in-app notifications") },
    "/notifications/read": { post: op("Notifications", "Mark notifications read (all, or the given ids)") },
    "/dashboards/customer": { get: op("Dashboards", "Customer summary") },
    "/dashboards/transport": { get: op("Dashboards", "Transport company / truck owner summary") },
    "/dashboards/driver": { get: op("Dashboards", "Driver summary") },
    "/dashboards/supplier": { get: op("Dashboards", "Material supplier summary") },
    "/admin/analytics": { get: op("Admin", "Platform analytics", { parameters: [{ name: "range", in: "query", schema: { enum: ["30d", "90d", "12m"] } }] }) },
    "/admin/verifications": { get: op("Admin", "Pending companies, vehicles and drivers") },
    "/admin/verifications/{kind}/{id}": {
      post: op("Admin", "Approve or reject", {
        parameters: [{ name: "kind", in: "path", required: true, schema: { enum: ["company", "vehicle", "driver"] } }, idParam],
        ...body({ decision: { enum: ["VERIFIED", "REJECTED"] }, note: { type: "string" } }, ["decision"]),
      }),
    },
    "/admin/users": { get: op("Admin", "Search users", { parameters: ["search", "role", "status", "page", "pageSize"].map((name) => ({ name, in: "query", schema: { type: "string" } })) }) },
    "/admin/users/{id}/status": { patch: op("Admin", "Activate, suspend or deactivate a user", { parameters: [idParam], ...body({ status: { enum: ["ACTIVE", "SUSPENDED", "DEACTIVATED"] } }, ["status"]) }) },
    "/admin/audit-logs": { get: op("Admin", "Audit log", { parameters: ["action", "page", "pageSize"].map((name) => ({ name, in: "query", schema: { type: "string" } })) }) },
  },
} as const
