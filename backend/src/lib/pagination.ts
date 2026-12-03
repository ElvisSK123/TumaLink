import { z } from "zod"

export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

export function paginate({ page, pageSize }: z.infer<typeof paginationQuery>) {
  return { skip: (page - 1) * pageSize, take: pageSize }
}

export function pageResult<T>(items: T[], total: number, { page, pageSize }: z.infer<typeof paginationQuery>) {
  return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
}
