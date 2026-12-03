import { Link } from "react-router"
import { motion, useReducedMotion } from "framer-motion"
import { Boxes, FileCheck2, Home, MapPin, Menu, Truck, Wallet } from "lucide-react"
import { useAuth } from "@/auth/auth-provider"
import { homePathFor } from "@/auth/experiences"
import { BrandWordmark } from "@/components/layout/brand-logo"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { cn } from "@/lib/utils"

/**
 * Public landing page at "/". One flat background colour (the brand canvas), navy type,
 * brand blue only for actions and the route line. The route line in the hero is the one animated
 * element: a truck travels the five real steps of a TumaLink booking.
 */

const STEPS = [
  {
    title: "Request",
    text: "Say what needs moving, from where to where, and when.",
  },
  {
    title: "Compare quotes",
    text: "Verified transporters send prices. You pick one.",
  },
  {
    title: "Pay",
    text: "MTN MoMo or bank transfer. Nothing is dispatched before it's confirmed.",
  },
  {
    title: "Track",
    text: "Follow the truck on the map with a live arrival estimate.",
  },
  {
    title: "Confirm delivery",
    text: "Check the delivery photos and close the booking.",
  },
]

const SERVICES = [
  {
    icon: Truck,
    name: "Freight",
    text: "Cargo between towns and across borders, matched to the right truck.",
    items: ["Pickup trucks to trailers", "Weight and cargo type on every quote", "Loading and delivery times you choose"],
  },
  {
    icon: Boxes,
    name: "Materials",
    text: "Order construction materials from suppliers and get them delivered to site.",
    items: ["Sand, gravel, stones, blocks and more", "Supplier price and delivery in one order", "Delivered to the site pin you drop"],
  },
  {
    icon: Home,
    name: "Moving",
    text: "House and office moves, with photos of your items before the truck arrives.",
    items: ["Rooms, floors and lift details", "Item photos shared with the mover", "Helpers for loading when you need them"],
  },
]

const PARTNERS = [
  {
    role: "Transport companies",
    text: "Receive booking requests, send quotes, dispatch your trucks and drivers, and see earnings per trip.",
    as: "TRANSPORT_COMPANY",
    cta: "Register your company",
  },
  {
    role: "Truck owners",
    text: "Put your own truck to work. Quote on jobs near you and drive them yourself or assign a driver.",
    as: "TRUCK_OWNER",
    cta: "Register your truck",
  },
  {
    role: "Drivers",
    text: "See your assigned trips, the pickup and drop-off on the map, and update each step from your phone.",
    as: "DRIVER",
    cta: "Register as a driver",
  },
  {
    role: "Material suppliers",
    text: "List your materials and prices, accept orders, and have them delivered by verified transporters.",
    as: "SUPPLIER",
    cta: "Register as a supplier",
  },
]

const SAFEGUARDS = [
  {
    icon: FileCheck2,
    title: "Checked before the first job",
    text: "Companies, trucks and drivers upload their registration, insurance and licence papers. Our team reviews them before anyone can take a booking.",
  },
  {
    icon: Wallet,
    title: "Paid before dispatch",
    text: "A trip starts only after MTN MoMo confirms the payment, or after our finance team matches a bank transfer to the statement.",
  },
  {
    icon: MapPin,
    title: "Visible on the road",
    text: "Drivers share their location during the trip, so you and the transporter see the same truck on the same map.",
  },
]

function useAccountLink() {
  const { user, status } = useAuth()
  return {
    signedIn: status !== "loading" && !!user,
    home: user ? homePathFor(user) : "/sign-in",
  }
}

function Header() {
  const { signedIn, home } = useAccountLink()
  const nav = [
    { href: "#services", label: "Services" },
    { href: "#how-it-works", label: "How it works" },
    { href: "#partners", label: "For transporters" },
  ]
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-8 px-5 sm:px-8">
        <Link to="/" aria-label="TumaLink home" className="rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <BrandWordmark className="h-7" />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
          {nav.map((n) => (
            <a
              key={n.href}
              href={n.href}
              className="rounded-sm transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {n.label}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          {signedIn ? (
            <Button asChild>
              <Link to={home}>Open dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" className="hidden sm:inline-flex">
                <Link to="/sign-in">Sign in</Link>
              </Button>
              <Button asChild>
                <Link to="/register">Get started</Link>
              </Button>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
                <Menu />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              {nav.map((n) => (
                <DropdownMenuItem key={n.href} asChild>
                  <a href={n.href}>{n.label}</a>
                </DropdownMenuItem>
              ))}
              {!signedIn && (
                <DropdownMenuItem asChild>
                  <Link to="/sign-in">Sign in</Link>
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}

/** The five booking steps on one route. The truck drives it once when the page opens. */
function BookingRoute() {
  const reduce = useReducedMotion()
  const duration = reduce ? 0 : 2.6
  const stopDelay = (i: number) => (reduce ? 0 : 0.5 + (i / (STEPS.length - 1)) * duration)

  return (
    <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20">
      <h2 id="how-title" className="sr-only">
        How a booking works
      </h2>

      {/* Wide screens: horizontal route */}
      <div className="relative hidden md:block">
        <div className="absolute top-[11px] right-[10%] left-[10%] h-0.5 bg-border" aria-hidden />
        <motion.div
          aria-hidden
          className="absolute top-[11px] left-[10%] h-0.5 origin-left bg-primary"
          style={{ width: "80%" }}
          initial={{ scaleX: 0 }}
          animate={{ scaleX: 1 }}
          transition={{ delay: 0.5, duration, ease: [0.45, 0, 0.2, 1] }}
        />
        <motion.div
          aria-hidden
          className="absolute top-[-5px] -ml-4 flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_0_0_6px_var(--background)]"
          initial={{ left: "10%" }}
          animate={{ left: "90%" }}
          transition={{ delay: 0.5, duration, ease: [0.45, 0, 0.2, 1] }}
        >
          <Truck className="size-4" />
        </motion.div>
        <ol className="relative grid grid-cols-5">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col items-center px-3 text-center">
              <motion.span
                aria-hidden
                className="size-6 rounded-full border-2 bg-background"
                initial={{ borderColor: "var(--border)" }}
                animate={{ borderColor: "var(--primary)" }}
                transition={{ delay: stopDelay(i), duration: 0.2 }}
              />
              <span className="num mt-5 text-xs text-muted-foreground">Step {i + 1}</span>
              <h3 className="mt-1 text-base font-semibold tracking-tight">{s.title}</h3>
              <p className="mt-2 max-w-[22ch] text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>

      {/* Phones: vertical route */}
      <div className="relative md:hidden">
        <div className="absolute top-3 bottom-3 left-[11px] w-0.5 bg-border" aria-hidden />
        <motion.div
          aria-hidden
          className="absolute top-3 bottom-3 left-[11px] w-0.5 origin-top bg-primary"
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ delay: 0.4, duration, ease: [0.45, 0, 0.2, 1] }}
        />
        <ol className="relative space-y-7">
          {STEPS.map((s, i) => (
            <li key={s.title} className="relative flex gap-5">
              <motion.span
                aria-hidden
                className="relative mt-0.5 size-6 shrink-0 rounded-full border-2 bg-background"
                initial={{ borderColor: "var(--border)" }}
                animate={{ borderColor: "var(--primary)" }}
                transition={{ delay: stopDelay(i), duration: 0.2 }}
              />
              <div>
                <span className="num text-xs text-muted-foreground">Step {i + 1}</span>
                <h3 className="text-base font-semibold tracking-tight">{s.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}

function SectionHeading({ id, title, text }: { id: string; title: string; text?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 id={id} className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-4xl">
        {title}
      </h2>
      {text && <p className="mt-4 text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">{text}</p>}
    </div>
  )
}

export function LandingPage() {
  const { signedIn, home } = useAccountLink()

  return (
    <div className="min-h-svh bg-background text-foreground">
      <a
        href="#main"
        className="sr-only rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
      >
        Skip to content
      </a>
      <Header />

      <main id="main">
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-5 pt-16 pb-20 sm:px-8 sm:pt-24 sm:pb-28">
          <h1 className="max-w-4xl text-[2.75rem] leading-[1.02] font-semibold tracking-[-0.045em] text-balance sm:text-6xl lg:text-[5.25rem]">
            Move freight, materials and homes across Rwanda.
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-pretty text-muted-foreground">
            Book a truck, compare quotes from verified transporters, pay with MTN MoMo or bank transfer, and follow the trip live on the map.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Button asChild size="lg" className="h-11 px-5 text-[0.95rem]">
              <Link to={signedIn ? home : "/register"}>{signedIn ? "Open dashboard" : "Book a delivery"}</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-11 bg-transparent px-5 text-[0.95rem]">
              <a href="#partners">I own trucks</a>
            </Button>
          </div>

          <div className="mt-20 sm:mt-28">
            <BookingRoute />
          </div>
        </section>

        {/* Services */}
        <section id="services" aria-labelledby="services-title" className="scroll-mt-20 border-t border-border">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <SectionHeading
              id="services-title"
              title="Three services, one way to book."
              text="Whether it's a container to Kigali, a load of sand for a site in Musanze or a family's move across town, the booking works the same way."
            />
            <div className="mt-14 grid gap-12 md:grid-cols-3 md:gap-0">
              {SERVICES.map((s, i) => (
                <article
                  key={s.name}
                  className={cn("md:px-8", i === 0 && "md:pl-0", i > 0 && "md:border-l md:border-border", i === SERVICES.length - 1 && "md:pr-0")}
                >
                  <s.icon className="size-6 text-primary" strokeWidth={1.75} aria-hidden />
                  <h3 className="mt-5 text-xl font-semibold tracking-tight">{s.name}</h3>
                  <p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">{s.text}</p>
                  <ul className="mt-6 space-y-2.5 text-sm">
                    {s.items.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/70" aria-hidden />
                        {item}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Partners */}
        <section id="partners" aria-labelledby="partners-title" className="scroll-mt-20 border-t border-border">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <SectionHeading
              id="partners-title"
              title="Built for the people who move it."
              text="Each partner gets their own workspace: quotes and dispatch for companies, a trip screen for drivers, orders for suppliers."
            />
            <ul className="mt-14 border-t border-border">
              {PARTNERS.map((p) => (
                <li key={p.role} className="grid gap-3 border-b border-border py-7 md:grid-cols-[14rem_1fr_auto] md:items-center md:gap-10">
                  <h3 className="text-lg font-semibold tracking-tight">{p.role}</h3>
                  <p className="max-w-xl text-[0.95rem] leading-relaxed text-muted-foreground">{p.text}</p>
                  <Link
                    to={`/register?as=${p.as}`}
                    className="justify-self-start rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:justify-self-end"
                  >
                    {p.cta}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Safeguards */}
        <section aria-labelledby="trust-title" className="border-t border-border">
          <div className="mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
            <SectionHeading id="trust-title" title="What happens behind every booking." />
            <dl className="mt-14 grid gap-12 md:grid-cols-3 md:gap-10">
              {SAFEGUARDS.map((s) => (
                <div key={s.title}>
                  <dt className="flex items-center gap-3 text-lg font-semibold tracking-tight">
                    <s.icon className="size-5 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
                    {s.title}
                  </dt>
                  <dd className="mt-3 text-[0.95rem] leading-relaxed text-muted-foreground">{s.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Closing call to action */}
        <section aria-labelledby="cta-title" className="border-t border-border">
          <div className="mx-auto flex max-w-6xl flex-col gap-8 px-5 py-20 sm:px-8 sm:py-28 md:flex-row md:items-end md:justify-between">
            <div className="max-w-2xl">
              <h2 id="cta-title" className="text-4xl leading-[1.05] font-semibold tracking-[-0.04em] text-balance sm:text-5xl">
                Have something to move?
              </h2>
              <p className="mt-4 text-lg text-muted-foreground">Create a free account and send your first request in a few minutes.</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg" className="h-11 px-5 text-[0.95rem]">
                <Link to={signedIn ? home : "/register"}>{signedIn ? "Open dashboard" : "Create an account"}</Link>
              </Button>
              {!signedIn && (
                <Button asChild size="lg" variant="outline" className="h-11 bg-transparent px-5 text-[0.95rem]">
                  <Link to="/sign-in">Sign in</Link>
                </Button>
              )}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 text-sm text-muted-foreground sm:px-8 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <BrandWordmark className="h-6" />
            <span>Kigali, Rwanda</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
            <a href="#services" className="hover:text-foreground">
              Services
            </a>
            <a href="#partners" className="hover:text-foreground">
              For transporters
            </a>
            <Link to="/sign-in" className="hover:text-foreground">
              Sign in
            </Link>
            <Link to="/register" className="hover:text-foreground">
              Create an account
            </Link>
          </nav>
          <span>© {new Date().getFullYear()} TumaLink</span>
        </div>
      </footer>
    </div>
  )
}
