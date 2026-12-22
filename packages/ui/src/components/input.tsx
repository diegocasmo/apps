import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"
import type { ComponentProps } from "react"

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        "h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base placeholder:text-muted-foreground read-only:bg-muted read-only:text-muted-foreground aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  )
}
