"use client"
import { type ComponentProps, useId } from "react"
import { useFormStatus } from "react-dom"
import { FormError } from "./form-error"
import { Input } from "./input"
import { Label } from "./label"

type Props = Omit<ComponentProps<typeof Input>, "disabled" | "id"> & {
  label: string
  error: string | undefined
}

export function TextField({ label, error, readOnly, ...props }: Props) {
  const id = useId()
  const { pending } = useFormStatus()
  const invalid = Boolean(error) && !pending
  return (
    <div className="grid gap-2 text-left">
      <Label htmlFor={id}>{label}</Label>
      <Input
        {...props}
        id={id}
        // Browsers drop keyboard focus from a disabled input.
        readOnly={readOnly || pending}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
      />
      {error && (
        <FormError id={`${id}-error`} className="text-sm">
          {error}
        </FormError>
      )}
    </div>
  )
}
