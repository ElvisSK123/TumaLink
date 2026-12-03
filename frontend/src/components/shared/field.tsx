import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from "react"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

type ControlProps = { id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }

/**
 * Label + control + hint/error, wired up for accessibility.
 * Pass an input element as the child, or a function `(props) => control` for components
 * such as Select whose focusable element is nested (e.g. inside a react-hook-form Controller).
 */
export function Field({
  label,
  error,
  hint,
  className,
  children,
}: {
  label: string
  error?: string
  hint?: string
  className?: string
  children: ReactElement<ControlProps> | ((props: Required<Pick<ControlProps, "id">> & ControlProps) => ReactNode)
}) {
  const id = useId()
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined
  const controlProps = { id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy }
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {typeof children === "function" ? children(controlProps) : isValidElement(children) ? cloneElement(children, controlProps) : children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  )
}
