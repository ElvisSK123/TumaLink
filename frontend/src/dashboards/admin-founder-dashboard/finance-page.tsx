import { useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router"
import { ArrowDownLeft, Banknote, Building2, Check, Loader2, RotateCcw, Undo2, Wallet, X } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { companyTypeLabel, formatDate, formatDateTime, formatInt, formatMoney, paymentMethodLabel } from "@/lib/format"
import type { CompanyType, Paged, PaymentMethod, PaymentState } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { StatCard, StatGrid } from "@/components/shared/stat-card"
import { PaymentStatusBadge } from "@/components/shared/status-badge"
import { BASE } from "./base"

interface Summary {
  currencyCode: string
  collected: string
  refunded: string
  platformRevenue: string
  owedToPartners: string
  pendingMobilePayments: number
  pendingBankTransfers: { id: string; reference: string; amount: string; currencyCode: string; createdAt: string; payer: { fullName: string; phone: string | null }; booking: { id: string; reference: string } }[]
  refundsDue: { id: string; reference: string; provider: PaymentMethod; amount: string; currencyCode: string; payerAccount: string | null; confirmedAt: string; providerTransactionId: string | null; payer: { fullName: string; phone: string | null; email: string }; booking: { id: string; reference: string; cancelledAt: string | null; cancellationReason: string | null } }[]
  balances: { company: { id: string; legalName: string; tradingName: string | null; type: CompanyType; phone: string }; earned: string; paidOut: string; balance: string; currencyCode: string }[]
}
interface PaymentRow {
  id: string
  reference: string
  provider: PaymentMethod
  amount: string
  currencyCode: string
  status: PaymentState
  failureReason: string | null
  providerTransactionId: string | null
  confirmedAt: string | null
  createdAt: string
  payer: { fullName: string }
  booking: { id: string; reference: string }
}

type DialogState =
  | { kind: "confirm"; payment: Summary["pendingBankTransfers"][number] }
  | { kind: "reject"; payment: Summary["pendingBankTransfers"][number] }
  | { kind: "refund"; payment: Summary["refundsDue"][number] }
  | { kind: "payout"; partner: Summary["balances"][number] }
  | null

const METHODS: PaymentMethod[] = ["MTN_MOMO", "AIRTEL_MONEY", "BANK_TRANSFER"]

function FinanceDialog({ state, onClose }: { state: DialogState; onClose: () => void }) {
  const qc = useQueryClient()
  const [ref, setRef] = useState("")
  const [amount, setAmount] = useState("")
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER")
  const [reason, setReason] = useState("")
  const act = useMutation({
    mutationFn: async () => {
      if (!state) return
      if (state.kind === "confirm") await api(`/admin/finance/payments/${state.payment.id}/confirm-bank`, { method: "POST", body: { bankReference: ref, amountReceived: amount } })
      if (state.kind === "reject") await api(`/admin/finance/payments/${state.payment.id}/reject-bank`, { method: "POST", body: { reason } })
      if (state.kind === "refund") await api(`/admin/finance/payments/${state.payment.id}/refund`, { method: "POST", body: { method, externalReference: ref } })
      if (state.kind === "payout") await api("/admin/finance/payouts", { method: "POST", body: { companyId: state.partner.company.id, amount, method, externalReference: ref } })
    },
    onSuccess: () => {
      toast.success({ confirm: "Payment confirmed. The customer and transporter were notified.", reject: "Transfer rejected. The customer was told.", refund: "Refund recorded", payout: "Payout recorded" }[state!.kind])
      void qc.invalidateQueries({ queryKey: ["admin", "finance"] })
      void qc.invalidateQueries({ queryKey: ["admin", "analytics"] })
      close()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const close = () => {
    setRef("")
    setAmount("")
    setReason("")
    setMethod("BANK_TRANSFER")
    onClose()
  }
  if (!state) return null

  const title = {
    confirm: `Confirm bank transfer ${state.kind === "confirm" ? state.payment.reference : ""}`,
    reject: "Reject bank transfer",
    refund: `Record refund of ${state.kind === "refund" ? state.payment.reference : ""}`,
    payout: `Record payout to ${state.kind === "payout" ? (state.partner.company.tradingName ?? state.partner.company.legalName) : ""}`,
  }[state.kind]
  const description = {
    confirm: "Only confirm after you see this transfer on TumaLink's bank statement. Enter what the statement shows.",
    reject: "Use this when no matching transfer arrived. The customer sees your reason and can pay again.",
    refund: "First send the money back through the provider or bank, then record it here with the transaction reference.",
    payout: "First send the money, then record it here. TumaLink doesn't move money itself yet.",
  }[state.kind]
  const valid =
    state.kind === "reject" ? reason.trim().length >= 5 : ref.trim().length >= 3 && (state.kind === "refund" || /^\d+(\.\d{1,2})?$/.test(amount.trim()))

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {state.kind === "confirm" && (
            <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              Expected: <span className="num font-medium">{formatMoney(state.payment.amount, state.payment.currencyCode)}</span> from {state.payment.payer.fullName}, reference{" "}
              <span className="num font-medium">{state.payment.reference}</span>
            </p>
          )}
          {state.kind === "refund" && (
            <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              Return <span className="num font-medium">{formatMoney(state.payment.amount, state.payment.currencyCode)}</span> to {state.payment.payer.fullName} via {paymentMethodLabel[state.payment.provider]}
              {state.payment.payerAccount && ` (${state.payment.payerAccount})`}.
            </p>
          )}
          {state.kind === "payout" && (
            <p className="rounded-md bg-muted/50 px-3 py-2 text-sm">
              Balance owed: <span className="num font-medium">{formatMoney(state.partner.balance, state.partner.currencyCode)}</span> · {state.partner.company.phone}
            </p>
          )}
          {state.kind === "reject" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="fin-reason">Reason</Label>
              <Textarea id="fin-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. No transfer with this reference received after 3 working days" />
            </div>
          ) : (
            <>
              {(state.kind === "refund" || state.kind === "payout") && (
                <div className="grid gap-1.5">
                  <Label htmlFor="fin-method">Sent via</Label>
                  <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                    <SelectTrigger id="fin-method" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {METHODS.map((m) => (
                        <SelectItem key={m} value={m}>
                          {paymentMethodLabel[m]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              {(state.kind === "confirm" || state.kind === "payout") && (
                <div className="grid gap-1.5">
                  <Label htmlFor="fin-amount">{state.kind === "confirm" ? "Amount received (RWF)" : "Amount sent (RWF)"}</Label>
                  <Input id="fin-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
                </div>
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="fin-ref">{state.kind === "confirm" ? "Bank transaction reference" : "Transaction reference"}</Label>
                <Input id="fin-ref" value={ref} onChange={(e) => setRef(e.target.value)} />
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button variant={state.kind === "reject" ? "destructive" : "default"} disabled={!valid || act.isPending} onClick={() => act.mutate()}>
            {act.isPending && <Loader2 className="animate-spin" />}
            {{ confirm: "Confirm payment", reject: "Reject transfer", refund: "Record refund", payout: "Record payout" }[state.kind]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function FinancePage() {
  const q = useQuery({ queryKey: ["admin", "finance", "summary"], queryFn: () => api<Summary>("/admin/finance/summary") })
  const [page, setPage] = useState(1)
  const payments = useQuery({ queryKey: ["admin", "finance", "payments", page], queryFn: () => api<Paged<PaymentRow>>("/admin/finance/payments", { query: { page } }), placeholderData: keepPreviousData })
  const [dialog, setDialog] = useState<DialogState>(null)

  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const s = q.data
  const c = s.currencyCode
  const owing = s.balances.filter((b) => Number(b.balance) > 0)

  return (
    <div className="space-y-6">
      <PageHeader title="Finance" description="Money in, platform revenue and what TumaLink owes partners. Nothing counts until the provider or the bank statement confirms it." />
      <StatGrid>
        <StatCard label="Collected from customers" icon={ArrowDownLeft} value={formatMoney(s.collected, c)} hint={`${formatMoney(s.refunded, c)} refunded`} />
        <StatCard label="Platform revenue" icon={Banknote} value={formatMoney(s.platformRevenue, c)} hint="Commission on completed bookings" />
        <StatCard label="Owed to partners" icon={Building2} value={formatMoney(s.owedToPartners, c)} hint={`${formatInt(owing.length)} partner${owing.length === 1 ? "" : "s"} to pay`} />
        <StatCard label="Waiting for confirmation" icon={Wallet} value={formatInt(s.pendingBankTransfers.length + s.pendingMobilePayments)} hint={`${formatInt(s.pendingBankTransfers.length)} bank · ${formatInt(s.pendingMobilePayments)} mobile money`} />
      </StatGrid>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>Bank transfers to confirm</CardTitle>
          <CardDescription>Match each against TumaLink's bank statement by reference and amount.</CardDescription>
        </CardHeader>
        <CardContent className={s.pendingBankTransfers.length ? "px-0" : undefined}>
          {s.pendingBankTransfers.length === 0 ? (
            <EmptyState icon={Check} title="Nothing waiting" />
          ) : (
            <Table>
              <TableBody>
                {s.pendingBankTransfers.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="pl-4">
                      <p className="num font-medium">{p.reference}</p>
                      <p className="text-xs text-muted-foreground">
                        {p.payer.fullName} · <Link to={`${BASE}/bookings/${p.booking.id}`} className="hover:underline">{p.booking.reference}</Link> · since {formatDate(p.createdAt)}
                      </p>
                    </TableCell>
                    <TableCell className="num text-right">{formatMoney(p.amount, p.currencyCode)}</TableCell>
                    <TableCell className="pr-4">
                      <div className="flex justify-end gap-1">
                        <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "reject", payment: p })}>
                          <X /> Not received
                        </Button>
                        <Button size="sm" onClick={() => setDialog({ kind: "confirm", payment: p })}>
                          <Check /> Confirm
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Refunds due</CardTitle>
            <CardDescription>Paid bookings that were cancelled.</CardDescription>
          </CardHeader>
          <CardContent className={s.refundsDue.length ? "px-0" : undefined}>
            {s.refundsDue.length === 0 ? (
              <EmptyState icon={Undo2} title="No refunds due" />
            ) : (
              <Table>
                <TableBody>
                  {s.refundsDue.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="pl-4">
                        <p className="font-medium">{p.payer.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {p.booking.reference} · {paymentMethodLabel[p.provider]} {p.payerAccount ?? ""}
                        </p>
                      </TableCell>
                      <TableCell className="num text-right">{formatMoney(p.amount, p.currencyCode)}</TableCell>
                      <TableCell className="pr-4 text-right">
                        <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "refund", payment: p })}>
                          <RotateCcw /> Record refund
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-none">
          <CardHeader>
            <CardTitle>Partner balances</CardTitle>
            <CardDescription>Transporters and suppliers, from completed bookings.</CardDescription>
          </CardHeader>
          <CardContent className={s.balances.length ? "px-0" : undefined}>
            {s.balances.length === 0 ? (
              <EmptyState icon={Building2} title="No partner earnings yet" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Partner</TableHead>
                    <TableHead className="text-right">Owed</TableHead>
                    <TableHead className="w-28 pr-4" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {s.balances.map((b) => (
                    <TableRow key={b.company.id}>
                      <TableCell className="pl-4">
                        <p className="font-medium">{b.company.tradingName ?? b.company.legalName}</p>
                        <p className="text-xs text-muted-foreground">
                          {companyTypeLabel[b.company.type]} · earned {formatMoney(b.earned, b.currencyCode)}, paid {formatMoney(b.paidOut, b.currencyCode)}
                        </p>
                      </TableCell>
                      <TableCell className="num text-right font-medium">{formatMoney(b.balance, b.currencyCode)}</TableCell>
                      <TableCell className="pr-4 text-right">
                        <Button size="sm" variant="outline" disabled={Number(b.balance) <= 0} onClick={() => setDialog({ kind: "payout", partner: b })}>
                          Pay out
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>All payments</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {!payments.data || payments.data.items.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">No payments yet.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Payment</TableHead>
                    <TableHead className="hidden md:table-cell">Method</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden pr-4 lg:table-cell">When</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.data.items.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="pl-4">
                        <p className="num font-medium">{p.reference}</p>
                        <p className="text-xs text-muted-foreground">
                          {p.payer.fullName} · <Link to={`${BASE}/bookings/${p.booking.id}`} className="hover:underline">{p.booking.reference}</Link>
                        </p>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {paymentMethodLabel[p.provider]}
                        {p.providerTransactionId && <p className="num text-xs text-muted-foreground">{p.providerTransactionId}</p>}
                      </TableCell>
                      <TableCell className="num text-right">{formatMoney(p.amount, p.currencyCode)}</TableCell>
                      <TableCell>
                        <PaymentStatusBadge status={p.status} />
                        {p.failureReason && p.status === "FAILED" && <p className="mt-0.5 max-w-48 text-xs text-muted-foreground">{p.failureReason}</p>}
                      </TableCell>
                      <TableCell className="num hidden pr-4 text-muted-foreground lg:table-cell">{formatDateTime(p.confirmedAt ?? p.createdAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="flex items-center justify-between border-t px-4 pt-3 text-sm">
                <span className="text-muted-foreground">
                  Page {payments.data.page} of {payments.data.totalPages}
                </span>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Previous
                  </Button>
                  <Button variant="outline" size="sm" disabled={page >= payments.data.totalPages} onClick={() => setPage((p) => p + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
      <FinanceDialog state={dialog} onClose={() => setDialog(null)} />
    </div>
  )
}
