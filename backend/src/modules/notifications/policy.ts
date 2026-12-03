/**
 * Which events leave the app as email and/or SMS. In-app notifications are always created.
 * SMS costs money per message, so it's kept for things that need attention soon.
 */
const SMS_TYPES = new Set([
  "quotation.new", // customer: an offer arrived
  "quotation.accepted", // transporter: you won the job
  "order.new", // supplier: new material order
  "payment.succeeded",
  "payment.failed",
  "payment.refunded",
  "booking.dispatched", // customer: driver assigned
  "booking.cancelled",
  "trip.assigned", // driver: new trip
  "trip.in_transit", // customer: goods on the way
  "trip.delivered",
  "payout.sent",
])

/** Step-by-step trip progress is useful in the app and by SMS, but too noisy for email. */
const NO_EMAIL_TYPES = new Set(["trip.en_route_to_pickup", "trip.loading", "trip.in_transit"])

export function channelsFor(type: string): { email: boolean; sms: boolean } {
  return { email: !NO_EMAIL_TYPES.has(type), sms: SMS_TYPES.has(type) }
}
