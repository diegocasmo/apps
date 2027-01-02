"use client"
import { type ComponentProps, useId } from "react"
import { FormError } from "./form-error"
import { Input } from "./input"
import { Label } from "./label"

type Props = Omit<ComponentProps<typeof Input>, "disabled" | "id"> & {
  label: string
  error: string | undefined
}

export function TextField({ label, error, ...props }: Props) {
  const id = useId()
  const invalid = Boolean(error)
  return (
    <div className="grid gap-2 text-left">
      <Label htmlFor={id}>{label}</Label>
      <Input
        {...props}
        id={id}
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
