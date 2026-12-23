import type { FieldValues, Path, UseFormSetError } from "react-hook-form"
import type { ApiError } from "./client"

// Pass the fields the form shows, because an error set on any other would be invisible.
export function showApiError<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fields: Path<T>[],
  { detail, errors = [] }: ApiError,
) {
  let shown = 0
  for (const field of fields) {
    const own = errors.filter(({ pointer }) => pointer === `#/${field.replaceAll(".", "/")}`)
    if (own.length === 0) continue
    const message = own.map((error) => error.detail).join(" ")
    setError(field, { message }, { shouldFocus: shown === 0 })
    shown += own.length
  }
  if (shown === 0 || shown < errors.length) setError("root.api", { message: detail })
}
