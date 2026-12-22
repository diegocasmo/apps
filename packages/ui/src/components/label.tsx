import { cn } from "cn"
import type { ComponentProps } from "react"

export function Label({
  className,
  htmlFor,
  ...props
}: ComponentProps<"label"> & { htmlFor: string }) {
  return (
    <label
      data-slot="label"
      htmlFor={htmlFor}
      className={cn("text-sm leading-none font-medium", className)}
      {...props}
    />
  )
}
