import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api/client"
import type { BookingDetail, BookingListItem, BookingStatus, Division, Paged } from "@/types/domain"

export const bookingKeys = {
  all: ["bookings"] as const,
  list: (scope: string, filters: object) => ["bookings", scope, filters] as const,
  detail: (id: string) => ["bookings", "detail", id] as const,
}

export interface BookingFilters {
  page: number
  status?: BookingStatus
  division?: Division
  search?: string
}

/** scope "mine" = the customer's own bookings, "admin" = every booking on the platform. */
export function useBookingList(scope: "mine" | "admin", filters: BookingFilters) {
  const path = scope === "admin" ? "/admin/bookings" : "/bookings"
  return useQuery({
    queryKey: bookingKeys.list(scope, filters),
    queryFn: () => api<Paged<BookingListItem>>(path, { query: { ...filters, pageSize: 20 } }),
    placeholderData: keepPreviousData,
  })
}

export const useBooking = (id: string) =>
  useQuery({ queryKey: bookingKeys.detail(id), queryFn: () => api<{ booking: BookingDetail }>(`/bookings/${id}`).then((r) => r.booking) })

/** Mutations that change a booking refresh every booking view and dashboard. */
export function useBookingAction<TVars>(fn: (vars: TVars) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bookingKeys.all })
      void qc.invalidateQueries({ queryKey: ["dashboard"] })
      void qc.invalidateQueries({ queryKey: ["transport"] })
      void qc.invalidateQueries({ queryKey: ["notifications"] })
    },
  })
}
