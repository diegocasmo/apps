"use client"
import { Button } from "@apps/ui/components/button"
import { FormError } from "@apps/ui/components/form-error"
import { authClient } from "../../auth-client"
import { useAuthMutation } from "../use-auth-mutation"

const failure = "This approval expired or failed. Start again from the app."

export function Approve() {
  const { run, isPending, isSuccess, error } = useAuthMutation({
    request: (accept: boolean) => authClient.oauth2.consent({ accept }),
    failure,
  })
  if (error) return <FormError>{failure}</FormError>
  const disabled = isPending || isSuccess
  return (
    <div className="flex justify-center gap-3">
      <Button disabled={disabled} focusableWhenDisabled onClick={() => run(true)}>
        Allow
      </Button>
      <Button
        variant="outline"
        disabled={disabled}
        focusableWhenDisabled
        onClick={() => run(false)}
      >
        Deny
      </Button>
    </div>
  )
}
