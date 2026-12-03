import wordmark from "@/assets/brand/tumalink-wordmark.png"
import wordmarkDark from "@/assets/brand/tumalink-wordmark-dark.png"
import mark from "@/assets/brand/tumalink-mark.png"
import markDark from "@/assets/brand/tumalink-mark-dark.png"
import { cn } from "@/lib/utils"

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex", className)}>
      <img src={wordmark} alt="TumaLink" className="h-full w-auto dark:hidden" />
      <img src={wordmarkDark} alt="TumaLink" className="hidden h-full w-auto dark:block" />
    </span>
  )
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex", className)}>
      <img src={mark} alt="TumaLink" className="h-full w-auto dark:hidden" />
      <img src={markDark} alt="TumaLink" className="hidden h-full w-auto dark:block" />
    </span>
  )
}
