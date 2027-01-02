import { Button } from "@apps/ui/components/button"
import { FormError } from "@apps/ui/components/form-error"
import type { ComponentProps } from "react"
import { type AuthMutationOptions, useAuthMutation } from "./use-auth-mutation"

type Props = Pick<
  ComponentProps<typeof Button>,
  "children" | "aria-label" | "disabled" | "variant" | "className"
> &
  AuthMutationOptions

export function AuthButton({ request, failure, onSuccess, disabled, ...props }: Props) {
  const { run, isPending, error, submittedAt } = useAuthMutation({ request, failure, onSuccess })
  return (
    <div>
      <Button
        variant="outline"
        {...props}
        disabled={disabled || isPending}
        focusableWhenDisabled
        onClick={() => run()}
      />
      {error && <FormError key={submittedAt}>{error.message}</FormError>}
    </div>
  )
}
