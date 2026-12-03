import type { Division } from "@/types/domain"
import { cn } from "@/lib/utils"

/** Division identity colours — validated for colour-blind separation in both themes. */
export const divisionColorVar: Record<Division, string> = {
  FREIGHT: "var(--chart-1)",
  MOVING: "var(--chart-2)",
  MATERIALS: "var(--chart-3)",
}

export function DivisionDot({ division, className }: { division: Division; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ backgroundColor: divisionColorVar[division] }} />
}
