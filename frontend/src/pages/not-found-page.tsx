import { Link } from "react-router"
import { Button } from "@/components/ui/button"

export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center text-center">
      <p className="num text-sm font-medium text-primary">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <p className="mt-2 text-sm text-muted-foreground">This page doesn't exist.</p>
      <Button asChild className="mt-6">
        <Link to="/">Go to my dashboard</Link>
      </Button>
    </div>
  )
}
