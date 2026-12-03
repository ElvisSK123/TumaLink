import { useState } from "react"
import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { ScrollText } from "lucide-react"
import { api } from "@/lib/api/client"
import { formatDateTime } from "@/lib/format"
import type { Paged } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { QueryError } from "@/components/shared/query-state"

interface AuditEntry {
  id: string
  action: string
  entityType: string
  entityId: string | null
  metadata: unknown
  ipAddress: string | null
  createdAt: string
  actor: { fullName: string; email: string } | null
}

export function AuditLogPage() {
  const [page, setPage] = useState(1)
  const q = useQuery({ queryKey: ["admin", "audit", page], queryFn: () => api<Paged<AuditEntry>>("/admin/audit-logs", { query: { page, pageSize: 30 } }), placeholderData: keepPreviousData })

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="Sign-ins, registrations, verification decisions and other sensitive actions." />
      {q.isError ? (
        <QueryError error={q.error} onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={ScrollText} title="Nothing recorded yet" />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">When</TableHead>
                <TableHead>Action</TableHead>
                <TableHead className="hidden md:table-cell">By</TableHead>
                <TableHead className="hidden lg:table-cell">Details</TableHead>
                <TableHead className="hidden pr-4 xl:table-cell">IP</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {q.data.items.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="num pl-4 whitespace-nowrap text-muted-foreground">{formatDateTime(e.createdAt)}</TableCell>
                  <TableCell>
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{e.action}</code>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{e.actor?.fullName ?? <span className="text-muted-foreground">Unknown</span>}</TableCell>
                  <TableCell className="hidden max-w-80 truncate text-xs text-muted-foreground lg:table-cell">{e.metadata ? JSON.stringify(e.metadata) : e.entityType}</TableCell>
                  <TableCell className="num hidden pr-4 text-xs text-muted-foreground xl:table-cell">{e.ipAddress ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
            <span className="text-muted-foreground">
              Page {q.data.page} of {q.data.totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= q.data.totalPages} onClick={() => setPage((p) => p + 1)}>
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  )
}
