import { Button } from "@apps/ui/components/button"
import { FormError } from "@apps/ui/components/form-error"
import { QueryClient, useMutation } from "@tanstack/react-query"
import { useState } from "react"

type Props = {
  children: string
  "aria-label"?: string
  disabled: boolean
  request: () => Promise<{ error: { message?: string } | null }>
  failure: string
  onSuccess: () => void
}

export function AuthButton({ request, failure, onSuccess, disabled, ...props }: Props) {
  const [client] = useState(() => new QueryClient())
  const { mutate, isPending, error, submittedAt } = useMutation(
    {
      networkMode: "always",
      mutationFn: async () => {
        const { error } = await request().catch(() => ({ error: { message: failure } }))
        if (error) throw new Error(error.message || failure)
      },
      onSuccess,
    },
    client,
  )

  function run() {
    // A second click can arrive before isPending renders. This client belongs to this button alone.
    if (!client.isMutating()) mutate()
  }

  return (
    <div>
      <Button
        {...props}
        variant="outline"
        disabled={disabled || isPending}
        focusableWhenDisabled
        onClick={run}
      />
      {error && <FormError key={submittedAt}>{error.message}</FormError>}
    </div>
  )
}
