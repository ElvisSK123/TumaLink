import { Link } from "react-router"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** "Back to home" link to the public landing page, shown in app headers. */
export function BackHomeButton({ className }: { className?: string }) {
  return (
    <Button asChild variant="ghost" size="sm" className={cn("text-muted-foreground hover:text-foreground", className)}>
      <Link to="/" aria-label="Back to the TumaLink home page">
        <ArrowLeft />
        <span>Back to home</span>
      </Link>
    </Button>
  )
}
