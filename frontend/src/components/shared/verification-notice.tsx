import { Clock3, ShieldAlert, ShieldCheck } from "lucide-react"
import type { VerificationStatus } from "@/types/domain"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"

/** Explains what verification means for the account and what happens next. */
export function VerificationNotice({ status, subject, note }: { status: VerificationStatus; subject: string; note?: string | null }) {
  if (status === "VERIFIED") return null
  if (status === "REJECTED") {
    return (
      <Alert variant="destructive">
        <ShieldAlert />
        <AlertTitle>{subject} was not approved</AlertTitle>
        <AlertDescription>{note ? `Reason: ${note}` : "Contact TumaLink support to find out what needs to change."}</AlertDescription>
      </Alert>
    )
  }
  return (
    <Alert className="border-warning/30 bg-warning-soft">
      {status === "PENDING" ? <Clock3 className="text-warning!" /> : <ShieldCheck />}
      <AlertTitle>{subject} is waiting for verification</AlertTitle>
      <AlertDescription>The TumaLink team checks registration details before you can take on work. You'll get a notification once it's reviewed.</AlertDescription>
    </Alert>
  )
}
