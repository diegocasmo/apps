"use client"
import { useActionState } from "react"
import { authClient } from "../../auth-client"

async function answer(_: boolean, form: FormData) {
  const accept = form.get("accept") === "true"
  const { error } = await authClient.oauth2.consent({ accept }).catch((error) => ({ error }))
  return Boolean(error)
}

export function Approve() {
  const [failed, action, pending] = useActionState(answer, false)
  if (failed) return <p>This approval expired or failed. Start again from the app.</p>
  return (
    <form action={action}>
      <fieldset disabled={pending}>
        <button type="submit" name="accept" value="true">
          Allow
        </button>{" "}
        <button type="submit" name="accept" value="false">
          Deny
        </button>
      </fieldset>
    </form>
  )
}
