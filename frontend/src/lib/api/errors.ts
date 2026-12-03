import type { FieldValues, Path, UseFormSetError } from "react-hook-form"
import { toast } from "sonner"
import { ApiError } from "./client"

/** Shows API errors: field errors go onto the form, everything else becomes a toast. */
export function handleFormError<T extends FieldValues>(err: unknown, setError?: UseFormSetError<T>) {
  if (err instanceof ApiError) {
    const fields = Object.entries(err.fieldErrors)
    if (setError && fields.length) {
      for (const [path, message] of fields) setError(path as Path<T>, { message })
      return
    }
    toast.error(err.message)
    return
  }
  toast.error("Something went wrong. Please try again.")
}

export const errorMessage = (err: unknown) => (err instanceof ApiError ? err.message : "Something went wrong. Please try again.")
