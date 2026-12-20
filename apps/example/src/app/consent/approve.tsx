"use client"
import { useState, useTransition } from "react"
import { authClient } from "../../auth-client"

export function Approve() {
  const [failed, setFailed] = useState(false)
  const [pending, startTransition] = useTransition()
  // On success the auth client leaves the page, so only a failure comes back here.
  const answer = (accept: boolean) =>
    startTransition(async () => {
      const { error } = await authClient.oauth2.consent({ accept }).catch((error) => ({ error }))
      if (error) setFailed(true)
    })
  if (failed) return <p>This approval expired or failed. Start again from the app.</p>
  return (
    <p>
      <button type="button" disabled={pending} onClick={() => answer(true)}>
        Allow
      </button>{" "}
      <button type="button" disabled={pending} onClick={() => answer(false)}>
        Deny
      </button>
    </p>
  )
}
