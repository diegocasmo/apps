"use client"
import { FormError } from "@apps/ui/components/form-error"
import { SubmitButton } from "@apps/ui/components/submit-button"
// oxlint-disable-next-line no-restricted-imports -- Allow and Deny submit the same form, the only action on this page.
import { useActionState } from "react"
import { authClient } from "../../auth-client"

async function answer(_: boolean, form: FormData) {
  const accept = form.get("accept") === "true"
  const { error } = await authClient.oauth2.consent({ accept }).catch((error) => ({ error }))
  return Boolean(error)
}

export function Approve() {
  const [failed, action] = useActionState(answer, false)
  if (failed)
    return <FormError>This approval expired or failed. Start again from the app.</FormError>
  return (
    <form action={action} className="flex justify-center gap-3">
      <SubmitButton name="accept" value="true">
        Allow
      </SubmitButton>
      <SubmitButton variant="outline" name="accept" value="false">
        Deny
      </SubmitButton>
    </form>
  )
}
