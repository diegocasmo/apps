"use client"
import { cn } from "cn"
import type { ComponentProps } from "react"
import { useFormStatus } from "react-dom"

export function FormError({ className, ...props }: ComponentProps<"p">) {
  const { pending } = useFormStatus()
  // Screen readers announce a repeated error only if it was removed in between.
  if (pending) return null
  return <p role="alert" className={cn("text-destructive", className)} {...props} />
}
