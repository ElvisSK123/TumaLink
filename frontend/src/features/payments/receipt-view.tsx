import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { ArrowLeft, Printer } from "lucide-react"
import { api } from "@/lib/api/client"
import { divisionLabel, formatDateTime, formatMoney, paymentMethodLabel, unitLabel } from "@/lib/format"
import type { Division, MaterialUnit, PaymentView } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { BrandWordmark } from "@/components/layout/brand-logo"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { PaymentStatusBadge } from "@/components/shared/status-badge"

interface ReceiptPayment extends PaymentView {
  payer: { fullName: string; email: string; phone: string | null }
  booking: {
    reference: string
    division: Division
    cargoDescription: string
    agreedPrice: string | null
    materialCost: string | null
    materialQuantity: string | null
    materialUnit: MaterialUnit | null
    material: { name: string } | null
    pickupLocation: { addressLine: string; city: string | null }
    dropoffLocation: { addressLine: string; city: string | null }
    supplierCompany: { legalName: string; tradingName: string | null } | null
    quotations: { company: { legalName: string; tradingName: string | null } }[]
  }
}

/** Printable receipt for a confirmed payment. */
export function ReceiptView({ paymentId, backTo }: { paymentId: string; backTo: string }) {
  const q = useQuery({ queryKey: ["payments", "receipt", paymentId], queryFn: () => api<{ payment: ReceiptPayment }>(`/payments/${paymentId}`).then((r) => r.payment) })
  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const p = q.data
  const b = p.booking
  const transporter = b.quotations[0]?.company
  const confirmed = p.status === "SUCCEEDED" || p.status === "REFUNDED"

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center justify-between print:hidden">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to={backTo}>
            <ArrowLeft /> Back to booking
          </Link>
        </Button>
        <Button variant="outline" size="sm" onClick={() => window.print()} disabled={!confirmed}>
          <Printer /> Print or save as PDF
        </Button>
      </div>
      <Card className="shadow-none print:border-0">
        <CardContent className="space-y-6 py-2">
          <div className="flex items-start justify-between">
            <div>
              <BrandWordmark className="h-5" />
              <p className="mt-1 text-xs text-muted-foreground">Kigali, Rwanda</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-semibold">{confirmed ? "Payment receipt" : "Payment (not confirmed)"}</p>
              <p className="num text-sm">{p.reference}</p>
              <div className="mt-1">
                <PaymentStatusBadge status={p.status} />
              </div>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-muted-foreground">Paid by</dt>
              <dd className="font-medium">{p.payer.fullName}</dd>
              <dd className="text-muted-foreground">{p.payer.email}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Confirmed</dt>
              <dd className="font-medium">{p.confirmedAt ? formatDateTime(p.confirmedAt) : "—"}</dd>
              <dd className="text-muted-foreground">
                {paymentMethodLabel[p.provider]}
                {p.payerAccount && ` · ${p.payerAccount}`}
              </dd>
              {p.providerTransactionId && <dd className="num text-muted-foreground">Transaction {p.providerTransactionId}</dd>}
            </div>
          </dl>
          <div className="rounded-lg border">
            <div className="border-b px-4 py-2 text-sm">
              <span className="font-medium">Booking {b.reference}</span> · {divisionLabel[b.division]}
              <p className="text-muted-foreground">
                {b.pickupLocation.city ?? b.pickupLocation.addressLine} → {b.dropoffLocation.city ?? b.dropoffLocation.addressLine} · {b.cargoDescription}
              </p>
            </div>
            <table className="w-full text-sm">
              <tbody>
                <tr className="border-b">
                  <td className="px-4 py-2">Transport{transporter && ` by ${transporter.tradingName ?? transporter.legalName}`}</td>
                  <td className="num px-4 py-2 text-right">{formatMoney(b.agreedPrice, p.currencyCode)}</td>
                </tr>
                {b.materialCost && (
                  <tr className="border-b">
                    <td className="px-4 py-2">
                      {b.material?.name} {Number(b.materialQuantity)} {b.materialUnit ? unitLabel[b.materialUnit] : ""}
                      {b.supplierCompany && ` from ${b.supplierCompany.tradingName ?? b.supplierCompany.legalName}`}
                    </td>
                    <td className="num px-4 py-2 text-right">{formatMoney(b.materialCost, p.currencyCode)}</td>
                  </tr>
                )}
                <tr>
                  <td className="px-4 py-2 font-semibold">Total paid</td>
                  <td className="num px-4 py-2 text-right font-semibold">{formatMoney(p.amount, p.currencyCode)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {p.status === "REFUNDED" && <p className="text-sm">This payment was refunded on {formatDateTime(p.refundedAt)}.</p>}
          <p className="text-xs text-muted-foreground">Issued by TumaLink. Keep this receipt for your records. Questions? Quote the payment reference {p.reference}.</p>
        </CardContent>
      </Card>
    </div>
  )
}
