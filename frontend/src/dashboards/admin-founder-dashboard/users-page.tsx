import { useState } from "react"
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { MoreHorizontal, Search, Users } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/auth/auth-provider"
import { api } from "@/lib/api/client"
import { errorMessage } from "@/lib/api/errors"
import { formatDate, formatInt, roleLabel } from "@/lib/format"
import type { Paged, RoleKey, UserStatus } from "@/types/domain"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { EmptyState } from "@/components/shared/empty-state"
import { PageHeader } from "@/components/shared/page-header"
import { QueryError } from "@/components/shared/query-state"
import { UserStatusBadge } from "@/components/shared/status-badge"
import { Skeleton } from "@/components/ui/skeleton"

interface AdminUser {
  id: string
  fullName: string
  email: string
  phone: string | null
  status: UserStatus
  createdAt: string
  lastLoginAt: string | null
  roles: RoleKey[]
  companies: { legalName: string }[]
}

const roles: RoleKey[] = ["CUSTOMER", "TRANSPORT_COMPANY_ADMIN", "TRUCK_OWNER", "DRIVER", "SUPPLIER_ADMIN", "PLATFORM_ADMIN"]

export function UsersPage() {
  const { user: me } = useAuth()
  const qc = useQueryClient()
  const [search, setSearch] = useState("")
  const [applied, setApplied] = useState("")
  const [role, setRole] = useState<string>("all")
  const [page, setPage] = useState(1)
  const q = useQuery({
    queryKey: ["admin", "users", applied, role, page],
    queryFn: () => api<Paged<AdminUser>>("/admin/users", { query: { search: applied, role: role === "all" ? undefined : role, page, pageSize: 20 } }),
    placeholderData: keepPreviousData,
  })
  const setStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: UserStatus }) => api(`/admin/users/${id}/status`, { method: "PATCH", body: { status } }),
    onSuccess: (_r, v) => {
      toast.success(v.status === "ACTIVE" ? "Account reactivated" : "Account suspended and signed out")
      void qc.invalidateQueries({ queryKey: ["admin", "users"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <div className="space-y-6">
      <PageHeader title="Users" description={q.data ? `${formatInt(q.data.total)} accounts` : undefined} />
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault()
          setPage(1)
          setApplied(search.trim())
        }}
      >
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-8" placeholder="Name, email or phone" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
        </div>
        <Select
          value={role}
          onValueChange={(v) => {
            setRole(v)
            setPage(1)
          }}
        >
          <SelectTrigger className="sm:w-56" aria-label="Filter by role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All account types</SelectItem>
            {roles.map((r) => (
              <SelectItem key={r} value={r}>
                {roleLabel[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      {q.isError ? (
        <QueryError error={q.error} onRetry={() => q.refetch()} />
      ) : q.isPending ? (
        <Skeleton className="h-96 rounded-xl" />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={Users} title="No accounts match" />
      ) : (
        <Card className="py-0 shadow-none">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">Name</TableHead>
                <TableHead className="hidden md:table-cell">Type</TableHead>
                <TableHead className="hidden lg:table-cell">Joined</TableHead>
                <TableHead className="hidden lg:table-cell">Last sign-in</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-10 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {q.data.items.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="pl-4">
                    <p className="font-medium">{u.fullName}</p>
                    <p className="text-xs text-muted-foreground">
                      {u.email}
                      {u.phone && ` · ${u.phone}`}
                    </p>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {u.roles.map((r) => roleLabel[r]).join(", ")}
                    {u.companies[0] && <p className="text-xs text-muted-foreground">{u.companies[0].legalName}</p>}
                  </TableCell>
                  <TableCell className="num hidden text-muted-foreground lg:table-cell">{formatDate(u.createdAt)}</TableCell>
                  <TableCell className="num hidden text-muted-foreground lg:table-cell">{u.lastLoginAt ? formatDate(u.lastLoginAt) : "Never"}</TableCell>
                  <TableCell>
                    <UserStatusBadge status={u.status} />
                  </TableCell>
                  <TableCell className="pr-4">
                    {u.id !== me?.id && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${u.fullName}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {u.status === "ACTIVE" ? (
                            <DropdownMenuItem onSelect={() => setStatus.mutate({ id: u.id, status: "SUSPENDED" })}>Suspend account</DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onSelect={() => setStatus.mutate({ id: u.id, status: "ACTIVE" })}>Reactivate account</DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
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
