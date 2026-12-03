import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Mail, MessageSquareText } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { formatDateTime } from "@/lib/format"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"

type DeliveryStatus = "QUEUED" | "SENT" | "FAILED" | "SKIPPED"
interface NotificationSettings {
  email: { enabled: boolean; address: string; available: boolean }
  sms: { enabled: boolean; phone: string | null; available: boolean }
  recent: { id: string; channel: "EMAIL" | "SMS"; recipient: string; subject: string | null; body: string; status: DeliveryStatus; lastError: string | null; sentAt: string | null; createdAt: string }[]
}

const statusLabel: Record<DeliveryStatus, string> = { QUEUED: "Sending", SENT: "Sent", FAILED: "Not delivered", SKIPPED: "Not sent" }
const statusClass: Record<DeliveryStatus, string> = {
  QUEUED: "bg-info-soft text-foreground",
  SENT: "bg-success-soft text-success",
  FAILED: "bg-danger-soft text-destructive",
  SKIPPED: "bg-muted text-muted-foreground",
}

const KEY = ["notification-settings"]

export function NotificationSettingsCard() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: KEY, queryFn: () => api<NotificationSettings>("/users/me/notification-settings") })
  const save = useMutation({
    mutationFn: (body: { email?: boolean; sms?: boolean }) => api<NotificationSettings>("/users/me/notification-settings", { method: "PATCH", body }),
    onSuccess: (next, body) => {
      qc.setQueryData(KEY, next)
      const [channel, on] = "email" in body ? ["Email", body.email] : ["SMS", body.sms]
      toast.success(`${channel} notifications turned ${on ? "on" : "off"}`)
    },
    onError: () => toast.error("Couldn't save the setting. Try again."),
  })

  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>You always see notifications inside TumaLink. Choose whether we also email or text you about quotes, payments and trips.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading || !data ? (
          <div className="space-y-3">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : (
          <>
            <div className="divide-y rounded-lg border">
              <ChannelRow
                icon={<Mail className="size-4" />}
                id="notify-email"
                title="Email"
                detail={data.email.address}
                checked={data.email.enabled}
                note={data.email.available ? null : "Email sending isn't switched on for TumaLink yet. Your choice is saved for when it is."}
                disabled={save.isPending}
                onChange={(v) => save.mutate({ email: v })}
              />
              <ChannelRow
                icon={<MessageSquareText className="size-4" />}
                id="notify-sms"
                title="SMS"
                detail={data.sms.phone ?? "Add a mobile number above to get texts"}
                checked={data.sms.enabled && !!data.sms.phone}
                note={!data.sms.phone ? null : data.sms.available ? "Only for things that need attention soon, like payments, a driver being assigned and deliveries." : "SMS sending isn't switched on for TumaLink yet. Your choice is saved for when it is."}
                disabled={save.isPending || !data.sms.phone}
                onChange={(v) => save.mutate({ sms: v })}
              />
            </div>

            <div>
              <h3 className="text-sm font-medium">Recent emails and texts</h3>
              {data.recent.length === 0 ? (
                <p className="mt-2 text-sm text-muted-foreground">Nothing has been sent to you yet. Messages appear here as your bookings move along.</p>
              ) : (
                <ul className="mt-3 divide-y rounded-lg border text-sm">
                  {data.recent.map((d) => (
                    <li key={d.id} className="flex items-start gap-3 px-3 py-2.5">
                      {d.channel === "EMAIL" ? <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : <MessageSquareText className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{d.subject ?? d.body}</p>
                        <p className="text-xs text-muted-foreground">
                          {d.recipient}, {formatDateTime(d.sentAt ?? d.createdAt)}
                          {d.status !== "SENT" && d.lastError ? `. ${d.lastError}` : ""}
                        </p>
                      </div>
                      <Badge variant="secondary" className={statusClass[d.status]}>
                        {statusLabel[d.status]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}

function ChannelRow(props: { icon: React.ReactNode; id: string; title: string; detail: string; checked: boolean; note: string | null; disabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start gap-3 p-3">
      <span className="mt-0.5 text-muted-foreground">{props.icon}</span>
      <div className="min-w-0 flex-1">
        <label htmlFor={props.id} className="text-sm font-medium">
          {props.title}
        </label>
        <p className="truncate text-sm text-muted-foreground">{props.detail}</p>
        {props.note && <p className="mt-1 text-xs text-muted-foreground">{props.note}</p>}
      </div>
      <Switch id={props.id} checked={props.checked} disabled={props.disabled} onCheckedChange={props.onChange} />
    </div>
  )
}
