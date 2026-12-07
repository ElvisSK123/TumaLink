import { useState } from "react"
import { Link } from "react-router"
import { Building2, CircleCheck, FlaskConical, Loader2, Receipt, Smartphone, Wallet } from "lucide-react"
import { toast } from "sonner"
import { ApiError } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { formatDateTime, formatMoney, paymentMethodLabel } from "@/lib/format"
import type { BankDetails, BookingDetail, PaymentMethod, PaymentView } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PaymentStatusBadge } from "@/components/shared/status-badge"
import { cn } from "@/lib/utils"
import { useCancelBankTransfer, usePaymentOptions, usePendingPayment, useStartPayment } from "./payments-api"

const methodIcon = { MTN_MOMO: Smartphone, AIRTEL_MONEY: Smartphone, BANK_TRANSFER: Building2, CARD: Wallet, TEST: FlaskConical }

function BankInstructions({ bank, payment }: { bank: BankDetails; payment: PaymentView }) {
  const rows: [string, string][] = [
    ["Bank", bank.bankName],
    ["Account name", bank.accountName],
    ["Account number", bank.accountNumber],
    ...(bank.swift ? [["SWIFT", bank.swift] as [string, string]] : []),
    ["Amount", formatMoney(payment.amount, payment.currencyCode)],
    ["Reference (required)", payment.reference],
  ]
  return (
    <div className="rounded-lg border bg-muted/40 p-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className={cn("font-medium", (k.startsWith("Reference") || k === "Account number") && "num")}>{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-muted-foreground">Write the reference exactly as shown so TumaLink finance can match your transfer. The booking is marked paid once finance confirms it on our bank statement, usually within one working day.</p>
    </div>
  )
}

function PayDialog({ booking, open, onOpenChange, methods, amount }: { booking: BookingDetail; open: boolean; onOpenChange: (o: boolean) => void; methods: { method: PaymentMethod; label: string; sandbox: boolean }[]; amount: string }) {
  const start = useStartPayment(booking.id)
  const [method, setMethod] = useState<PaymentMethod>(methods[0]?.method ?? "BANK_TRANSFER")
  const [phone, setPhone] = useState("+250")
  const [phoneError, setPhoneError] = useState<string | null>(null)
  const selected = methods.find((m) => m.method === method)
  const isMobile = method === "MTN_MOMO" || method === "AIRTEL_MONEY"
  const isTest = method === "TEST"

  const submit = async () => {
    setPhoneError(null)
    if (isMobile && !/^\+[1-9]\d{7,14}$/.test(phone.trim())) return setPhoneError("Use international format, e.g. +250788123456")
    try {
      await start.mutateAsync({ method, ...(isMobile ? { phone: phone.trim() } : {}) })
      if (isTest) toast.success("Test payment recorded", { description: "The booking is marked paid. No real money moved." })
      else toast.success(isMobile ? "Check your phone" : "Bank transfer details ready", { description: isMobile ? "Approve the payment request with your MoMo PIN." : "Pay with the reference shown." })
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors.phone) setPhoneError(err.fieldErrors.phone)
      else toast.error(errorMessage(err))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pay {formatMoney(amount, booking.currencyCode)}</DialogTitle>
          <DialogDescription>For {booking.reference}. Your transporter can dispatch the truck as soon as the payment is confirmed.</DialogDescription>
        </DialogHeader>
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Pay with</legend>
          {methods.map((m) => {
            const Icon = methodIcon[m.method]
            return (
              <label key={m.method} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border p-3 has-focus-visible:ring-3 has-focus-visible:ring-ring/50", method === m.method ? "border-primary bg-info-soft" : "hover:bg-muted/50")}>
                <input type="radio" name="pay-method" className="sr-only" checked={method === m.method} onChange={() => setMethod(m.method)} aria-label={m.label} />
                <Icon className="size-4 text-muted-foreground" />
                <span className="flex-1 text-sm font-medium">{m.label}</span>
                {m.sandbox && (
                  <span className="inline-flex items-center gap-1 rounded bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">
                    <FlaskConical className="size-3" /> Test mode
                  </span>
                )}
              </label>
            )
          })}
        </fieldset>
        {isMobile && (
          <div className="grid gap-1.5">
            <Label htmlFor="momo-phone">{selected?.label} number to charge</Label>
            <Input id="momo-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} aria-invalid={!!phoneError} aria-describedby="momo-phone-help" />
            <p id="momo-phone-help" className={cn("text-xs", phoneError ? "text-destructive" : "text-muted-foreground")}>
              {phoneError ?? "You'll get a prompt on this phone to approve with your PIN."}
            </p>
          </div>
        )}
        {selected?.sandbox && (
          <p className="rounded-md bg-warning-soft px-3 py-2 text-xs">
            {isTest ? "For trying TumaLink before real payments are set up. The booking is marked paid straight away and no money moves." : "Test mode: this uses the MTN sandbox. No real money moves."}
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={start.isPending}>
            {start.isPending && <Loader2 className="animate-spin" />}
            {isTest ? "Pay (test)" : isMobile ? "Send payment request" : "Show bank details"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Payment panel on a booking: pay, follow a pending payment, see receipts and refunds. */
export function PaymentCard({ booking, receiptPath }: { booking: BookingDetail; receiptPath: (paymentId: string) => string }) {
  const options = usePaymentOptions(booking.id, booking.viewer.isCustomer && !!booking.agreedPrice)
  const [open, setOpen] = useState(false)
  const latest = options.data?.payments[0] ?? null
  const pending = usePendingPayment(latest, booking.id)
  const cancelBank = useCancelBankTransfer(booking.id)
  if (!booking.viewer.isCustomer || !booking.agreedPrice || !options.data) return null
  const o = options.data
  const current = pending.data ?? latest
  const paid = o.payments.find((p) => p.status === "SUCCEEDED" || p.status === "REFUNDED")

  return (
    <Card className={cn("shadow-none", o.payable && !current?.status.match(/PENDING|INITIATED/) && "border-primary/40")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="size-4" /> Payment
        </CardTitle>
        <CardDescription>
          {o.paidAt ? (
            <span className="inline-flex items-center gap-1 text-success">
              <CircleCheck className="size-3.5" /> Paid {formatDateTime(o.paidAt)}
            </span>
          ) : o.payable ? (
            `Pay ${formatMoney(o.amountDue, o.currencyCode)} so the transporter can dispatch your truck.`
          ) : booking.status === "CANCELLED" ? (
            "Booking cancelled."
          ) : (
            "Payment opens once you accept a quotation."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {current && (current.status === "PENDING" || current.status === "INITIATED") && current.provider !== "BANK_TRANSFER" && (
          <div className="flex items-start gap-3 rounded-lg border border-warning/30 bg-warning-soft p-3" role="status" aria-live="polite">
            <Loader2 className="mt-0.5 size-4 animate-spin text-warning" />
            <div>
              <p className="font-medium">Approve the payment on your phone</p>
              <p className="text-muted-foreground">
                {paymentMethodLabel[current.provider]} {current.payerAccount} · {formatMoney(current.amount, current.currencyCode)}. If no prompt appears, check pending approvals in your MoMo menu. This page updates automatically.
              </p>
            </div>
          </div>
        )}
        {current?.provider === "BANK_TRANSFER" && current.status === "PENDING" && o.bank && (
          <>
            <BankInstructions bank={o.bank} payment={current} />
            <Button variant="ghost" size="sm" disabled={cancelBank.isPending} onClick={() => cancelBank.mutate(current.id, { onSuccess: () => toast.success("Bank transfer cancelled"), onError: (e) => toast.error(errorMessage(e)) })}>
              Pay another way instead
            </Button>
          </>
        )}
        {current?.status === "FAILED" && !o.paidAt && <p className="rounded-md bg-danger-soft px-3 py-2 text-destructive">Last attempt failed: {current.failureReason ?? "the payment didn't go through"}.</p>}

        {o.payable && !(current && (current.status === "PENDING" || current.status === "INITIATED")) && (
          o.methods.length ? (
            <Button className="w-full" onClick={() => setOpen(true)}>
              <Wallet /> Pay {formatMoney(o.amountDue, o.currencyCode)}
            </Button>
          ) : (
            <p className="text-muted-foreground">Online payment isn't switched on yet. TumaLink will contact you.</p>
          )
        )}

        {paid && (
          <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2">
            <span>
              {paymentMethodLabel[paid.provider]} · <span className="num">{paid.reference}</span>
            </span>
            <span className="flex items-center gap-2">
              <PaymentStatusBadge status={paid.status} />
              <Button asChild variant="ghost" size="sm">
                <Link to={receiptPath(paid.id)}>
                  <Receipt /> Receipt
                </Link>
              </Button>
            </span>
          </div>
        )}
        {paid?.status === "SUCCEEDED" && booking.status === "CANCELLED" && <p className="text-muted-foreground">Refund in progress. You'll be notified when it's sent.</p>}
        {paid?.status === "REFUNDED" && <p className="text-muted-foreground">Refunded {formatDateTime(paid.refundedAt)}.</p>}
      </CardContent>
      {o.methods.length > 0 && <PayDialog booking={booking} open={open} onOpenChange={setOpen} methods={o.methods} amount={o.amountDue ?? "0"} />}
    </Card>
  )
}
