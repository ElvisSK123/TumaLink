import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Loader2, ShieldCheck, X } from "lucide-react"
import { toast } from "sonner"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { companyTypeLabel, formatDate, formatInt, formatKg } from "@/lib/format"
import type { CompanyType, VerificationStatus } from "@/types/domain"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { PageSkeleton, QueryError } from "@/components/shared/query-state"
import { VerificationBadge } from "@/components/shared/status-badge"
import type { DocumentItem } from "@/features/documents/documents-api"
import { VerificationPapers } from "./verification-papers"

interface Queue {
  companies: { id: string; type: CompanyType; legalName: string; tradingName: string | null; registrationNumber: string | null; phone: string; email: string | null; createdAt: string; address: { city: string | null } | null; members: { user: { fullName: string; email: string } }[]; documents: DocumentItem[] }[]
  vehicles: { id: string; registrationNumber: string; make: string; model: string; manufactureYear: number; capacityKg: number; insuranceProvider: string | null; insurancePolicyNumber: string | null; insuranceExpiresAt: string | null; transportAuthorization: string | null; createdAt: string; category: { name: string }; company: { id: string; legalName: string; tradingName: string | null; verificationStatus: VerificationStatus }; documents: DocumentItem[] }[]
  drivers: { id: string; licenceNumber: string; licenceCategories: string[]; licenceExpiresAt: string; nationalIdNumber: string | null; createdAt: string; user: { fullName: string; email: string; phone: string | null }; company: { legalName: string; tradingName: string | null } | null; documents: DocumentItem[] }[]
  required: { company: Record<CompanyType, string[]>; vehicle: string[]; driver: string[] }
}
type Kind = "company" | "vehicle" | "driver"
type Target = { kind: Kind; id: string; name: string; decision: "VERIFIED" | "REJECTED" }

function DecisionButtons({ onDecide, name, kind, id }: { onDecide: (t: Target) => void; name: string; kind: Kind; id: string }) {
  return (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="outline" onClick={() => onDecide({ kind, id, name, decision: "REJECTED" })} aria-label={`Reject ${name}`}>
        <X /> Reject
      </Button>
      <Button size="sm" onClick={() => onDecide({ kind, id, name, decision: "VERIFIED" })} aria-label={`Approve ${name}`}>
        <Check /> Approve
      </Button>
    </div>
  )
}

export function VerificationsPage() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ["admin", "verifications"], queryFn: () => api<Queue>("/admin/verifications") })
  const [target, setTarget] = useState<Target | null>(null)
  const [note, setNote] = useState("")
  const decide = useMutation({
    mutationFn: (t: Target) => api(`/admin/verifications/${t.kind}/${t.id}`, { method: "POST", body: { decision: t.decision, note: note.trim() || null } }),
    onSuccess: (_r, t) => {
      toast.success(`${t.name} ${t.decision === "VERIFIED" ? "approved" : "rejected"}`, { description: "The account owner has been notified." })
      setTarget(null)
      setNote("")
      void qc.invalidateQueries({ queryKey: ["admin"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (q.isPending) return <PageSkeleton />
  if (q.isError) return <QueryError error={q.error} onRetry={() => q.refetch()} />
  const { companies, vehicles, drivers } = q.data
  const rejecting = target?.decision === "REJECTED"

  return (
    <div className="space-y-6">
      <PageHeader title="Verification" description="Open each paper, compare it with the details given, then approve. Missing papers are flagged. Every decision is recorded in the audit log." />
      <Tabs defaultValue="companies">
        <TabsList>
          <TabsTrigger value="companies">
            Businesses <Badge variant="secondary" className="num ml-1">{formatInt(companies.length)}</Badge>
          </TabsTrigger>
          <TabsTrigger value="vehicles">
            Vehicles <Badge variant="secondary" className="num ml-1">{formatInt(vehicles.length)}</Badge>
          </TabsTrigger>
          <TabsTrigger value="drivers">
            Drivers <Badge variant="secondary" className="num ml-1">{formatInt(drivers.length)}</Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="companies" className="mt-4">
          {companies.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No businesses waiting" />
          ) : (
            <Card className="py-0 shadow-none">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Business</TableHead>
                    <TableHead className="hidden md:table-cell">RDB / TIN</TableHead>
                    <TableHead className="hidden lg:table-cell">Owner</TableHead>
                    <TableHead className="hidden sm:table-cell">Papers</TableHead>
                    <TableHead className="pr-4 text-right">Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {companies.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="pl-4">
                        <p className="font-medium">{c.tradingName ?? c.legalName}</p>
                        <p className="text-xs text-muted-foreground">
                          {companyTypeLabel[c.type]} · {c.address?.city ?? "—"} · {c.phone}
                        </p>
                      </TableCell>
                      <TableCell className="num hidden md:table-cell">{c.registrationNumber ?? "—"}</TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {c.members[0]?.user.fullName}
                        <p className="text-xs text-muted-foreground">{c.members[0]?.user.email}</p>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <VerificationPapers docs={c.documents} required={q.data.required.company[c.type]} />
                        <p className="mt-1 text-xs text-muted-foreground">Submitted {formatDate(c.createdAt)}</p>
                      </TableCell>
                      <TableCell className="pr-4">
                        <DecisionButtons kind="company" id={c.id} name={c.tradingName ?? c.legalName} onDecide={setTarget} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="vehicles" className="mt-4">
          {vehicles.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No vehicles waiting" />
          ) : (
            <Card className="py-0 shadow-none">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Vehicle</TableHead>
                    <TableHead className="hidden md:table-cell">Owner</TableHead>
                    <TableHead className="hidden lg:table-cell">Insurance / authorization</TableHead>
                    <TableHead className="hidden sm:table-cell">Papers</TableHead>
                    <TableHead className="pr-4 text-right">Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {vehicles.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="pl-4">
                        <p className="num font-medium">{v.registrationNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {v.category.name} · {v.make} {v.model} {v.manufactureYear} · {formatKg(v.capacityKg)}
                        </p>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {v.company.tradingName ?? v.company.legalName}
                        <div className="mt-0.5">
                          <VerificationBadge status={v.company.verificationStatus} />
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-sm lg:table-cell">
                        {v.insurancePolicyNumber ? `${v.insuranceProvider ?? ""} ${v.insurancePolicyNumber} · until ${formatDate(v.insuranceExpiresAt)}` : <span className="text-warning">No insurance given</span>}
                        <p className="text-xs text-muted-foreground">{v.transportAuthorization ? `Authorization ${v.transportAuthorization}` : "No transport authorization given"}</p>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <VerificationPapers docs={v.documents} required={q.data.required.vehicle} />
                      </TableCell>
                      <TableCell className="pr-4">
                        <DecisionButtons kind="vehicle" id={v.id} name={v.registrationNumber} onDecide={setTarget} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="drivers" className="mt-4">
          {drivers.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No drivers waiting" />
          ) : (
            <Card className="py-0 shadow-none">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">Driver</TableHead>
                    <TableHead className="hidden md:table-cell">Licence</TableHead>
                    <TableHead className="hidden lg:table-cell">Works for</TableHead>
                    <TableHead className="hidden sm:table-cell">Papers</TableHead>
                    <TableHead className="pr-4 text-right">Decision</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {drivers.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="pl-4">
                        <p className="font-medium">{d.user.fullName}</p>
                        <p className="text-xs text-muted-foreground">{d.user.phone ?? d.user.email}</p>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <p className="num">{d.licenceNumber}</p>
                        <p className="text-xs text-muted-foreground">
                          {d.licenceCategories.join(", ")} · until {formatDate(d.licenceExpiresAt)}
                        </p>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground lg:table-cell">{d.company ? (d.company.tradingName ?? d.company.legalName) : "Not linked yet"}</TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <VerificationPapers docs={d.documents} required={q.data.required.driver} />
                      </TableCell>
                      <TableCell className="pr-4">
                        <DecisionButtons kind="driver" id={d.id} name={d.user.fullName} onDecide={setTarget} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={!!target} onOpenChange={(o) => !o && (setTarget(null), setNote(""))}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {rejecting ? "Reject" : "Approve"} {target?.name}?
            </DialogTitle>
            <DialogDescription>{rejecting ? "Tell them what to fix. They'll see this reason." : "They'll be able to take on work on TumaLink."}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="decision-note">{rejecting ? "Reason (required)" : "Note (optional)"}</Label>
            <Textarea id="decision-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={3} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button
              variant={rejecting ? "destructive" : "default"}
              disabled={decide.isPending || (rejecting && note.trim().length < 5)}
              onClick={() => target && decide.mutate(target)}
            >
              {decide.isPending && <Loader2 className="animate-spin" />}
              {rejecting ? "Reject" : "Approve"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
