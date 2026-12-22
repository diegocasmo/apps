import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "inline-flex h-11 shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding px-4 text-base font-medium whitespace-nowrap select-none data-disabled:cursor-not-allowed data-disabled:border-input data-disabled:bg-muted data-disabled:text-muted-foreground",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground not-data-disabled:hover:underline",
        outline: "border-input bg-background text-foreground not-data-disabled:hover:bg-muted",
      },
    },
    defaultVariants: { variant: "default" },
  },
)

export function Button({
  className,
  variant,
  ...props
}: Omit<ButtonPrimitive.Props, "className"> &
  VariantProps<typeof buttonVariants> & { className?: string }) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, className }))}
      {...props}
    />
  )
}
