import { useState, type ChangeEvent } from "react"
import type { DropdownProps } from "react-day-picker"
import { format, isValid, parse } from "date-fns"
import { CalendarDays, Clock, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

/** Values stay "YYYY-MM-DD" strings, exactly what <input type="date"> gave, so forms and the API don't change. */
const toDate = (v: string | undefined) => {
  if (!v) return undefined
  const d = parse(v, "yyyy-MM-dd", new Date())
  return isValid(d) ? d : undefined
}
const toValue = (d: Date | undefined) => (d ? format(d, "yyyy-MM-dd") : "")
const startOfToday = () => {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/** Month and year menus inside the calendar, drawn with the app's Select instead of the browser's own list. */
function CalendarDropdown({ value, onChange, options = [], "aria-label": ariaLabel }: DropdownProps) {
  return (
    <Select
      value={value === undefined ? undefined : String(value)}
      onValueChange={(v) => onChange?.({ target: { value: v } } as ChangeEvent<HTMLSelectElement>)}
    >
      <SelectTrigger size="sm" aria-label={ariaLabel} className="gap-1 border-none px-2 font-medium shadow-none hover:bg-muted dark:bg-transparent">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="max-h-64 min-w-0">
        {options.map((o) => (
          <SelectItem key={o.value} value={String(o.value)} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

type ControlProps = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }

/**
 * Date field in the TumaLink style (replaces the browser's own date picker).
 * `min: "today"` blocks past days; `yearsAhead` sets how far the year menu goes (licences, insurance).
 * The calendar always has month and year menus, so far-off dates are two clicks away.
 */
export function DatePicker({
  value,
  onChange,
  placeholder = "Pick a date",
  min,
  yearsAhead = 2,
  clearable = false,
  className,
  ...control
}: ControlProps & {
  value: string | undefined
  onChange: (value: string) => void
  placeholder?: string
  min?: "today" | "tomorrow"
  yearsAhead?: number
  clearable?: boolean
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const selected = toDate(value)
  const earliest = min ? new Date(startOfToday().getTime() + (min === "tomorrow" ? 86_400_000 : 0)) : undefined
  const lastYear = new Date().getFullYear() + yearsAhead

  return (
    <div className={cn("relative", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            {...control}
            className={cn(
              "h-8 w-full justify-start gap-2 bg-transparent px-2.5 font-normal dark:bg-input/30",
              !selected && "text-muted-foreground",
              clearable && selected && "pr-8",
              "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
            )}
          >
            <CalendarDays className="text-muted-foreground" />
            {selected ? format(selected, "EEE d MMM yyyy") : placeholder}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected ?? earliest}
            onSelect={(d) => {
              onChange(toValue(d))
              setOpen(false)
            }}
            disabled={earliest ? { before: earliest } : undefined}
            captionLayout="dropdown"
            components={{ Dropdown: CalendarDropdown }}
            startMonth={earliest ?? new Date(new Date().getFullYear() - 1, 0)}
            endMonth={new Date(lastYear, 11)}
            autoFocus
          />
        </PopoverContent>
      </Popover>
      {clearable && selected && (
        <button
          type="button"
          aria-label="Clear date"
          onClick={() => onChange("")}
          className="absolute inset-y-0 right-0 flex w-8 items-center justify-center rounded-r-lg text-muted-foreground hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  )
}

/** Half-hour slots from 05:00 to 22:00, the hours trucks are usually loaded. */
const TIME_SLOTS = Array.from({ length: (22 - 5) * 2 + 1 }, (_, i) => {
  const minutes = 5 * 60 + i * 30
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
})

/** Time field in the TumaLink style (replaces the browser's own time picker). Value is "HH:mm". */
export function TimePicker({ value, onChange, className, ...control }: ControlProps & { value: string | undefined; onChange: (value: string) => void; className?: string }) {
  // Keep a time set elsewhere (e.g. 07:15) selectable.
  const slots = value && !TIME_SLOTS.includes(value) ? [...TIME_SLOTS, value].sort() : TIME_SLOTS
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger {...control} className={cn("w-full", className)}>
        {/* Radix drops className on SelectValue, so this span keeps the icon and time on the left like the date field. */}
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Clock className="text-muted-foreground" />
          <SelectValue placeholder="Pick a time" />
        </span>
      </SelectTrigger>
      <SelectContent className="max-h-64">
        {slots.map((t) => (
          <SelectItem key={t} value={t}>
            {t}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
