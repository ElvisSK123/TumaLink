import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api/client"
import type { BankDetails, PaymentOptions, PaymentView } from "@/types/domain"

export const paymentKeys = {
  options: (bookingId: string) => ["payments", "options", bookingId] as const,
  payment: (id: string) => ["payments", "detail", id] as const,
}

export const usePaymentOptions = (bookingId: string, enabled = true) =>
  useQuery({ queryKey: paymentKeys.options(bookingId), queryFn: () => api<PaymentOptions>("/payments/options", { query: { bookingId } }), enabled })

/** Re-checks a pending mobile-money payment with the provider every few seconds until it settles. */
export function usePendingPayment(payment: PaymentView | null, bookingId: string) {
  const qc = useQueryClient()
  const pending = !!payment && payment.provider !== "BANK_TRANSFER" && (payment.status === "PENDING" || payment.status === "INITIATED")
  return useQuery({
    queryKey: paymentKeys.payment(payment?.id ?? "none"),
    queryFn: async () => {
      const r = await api<{ payment: PaymentView }>(`/payments/${payment!.id}`, { query: { refresh: "1" } })
      if (r.payment.status !== "PENDING" && r.payment.status !== "INITIATED") {
        void qc.invalidateQueries({ queryKey: paymentKeys.options(bookingId) })
        void qc.invalidateQueries({ queryKey: ["bookings"] })
        void qc.invalidateQueries({ queryKey: ["dashboard"] })
        void qc.invalidateQueries({ queryKey: ["notifications"] })
      }
      return r.payment
    },
    enabled: pending,
    refetchInterval: (q) => (q.state.data && q.state.data.status !== "PENDING" && q.state.data.status !== "INITIATED" ? false : 5000),
  })
}

export function useStartPayment(bookingId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: { method: string; phone?: string }) =>
      api<{ payment: PaymentView; bank: BankDetails | null; sandbox?: boolean }>("/payments", { method: "POST", body: { bookingId, ...body } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: paymentKeys.options(bookingId) }),
  })
}

export function useCancelBankTransfer(bookingId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (paymentId: string) => api(`/payments/${paymentId}/cancel`, { method: "POST" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: paymentKeys.options(bookingId) }),
  })
}
