import { cn } from "cn"
import type { ComponentProps } from "react"

export function FormError({ className, ...props }: ComponentProps<"p">) {
  return <p role="alert" className={cn("text-destructive", className)} {...props} />
}
