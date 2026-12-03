import type { ReactNode } from "react"
import { Link } from "react-router"
import { BackHomeButton } from "@/components/layout/back-home-button"
import { BrandWordmark } from "@/components/layout/brand-logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"

export function AuthLayout({ title, description, children, wide }: { title: string; description?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <header className="flex h-14 items-center justify-between px-4 md:px-8">
        <Link to="/" aria-label="TumaLink home page" className="rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <BrandWordmark className="h-5" />
        </Link>
        <ThemeToggle />
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-6 pb-16 md:pt-14">
        <div className={wide ? "w-full max-w-2xl" : "w-full max-w-sm"}>
          <BackHomeButton className="mb-4 -ml-2.5" />
          <h1 className="text-2xl font-semibold">{title}</h1>
          {description && <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>}
          <div className="mt-6">{children}</div>
        </div>
      </main>
      <footer className="px-4 pb-6 text-center text-xs text-muted-foreground">Freight · Materials · Moving — Rwanda</footer>
    </div>
  )
}
