"use client"
import { useState } from "react"
import { authClient } from "../../auth-client"

export function Approve() {
  const [failed, setFailed] = useState(false)
  // On success the auth client leaves the page, so only a failure comes back here.
  const answer = (accept: boolean) =>
    authClient.oauth2.consent({ accept }).then(
      ({ error }) => setFailed(Boolean(error)),
      () => setFailed(true),
    )
  if (failed) return <p>This approval expired or failed. Start again from the app.</p>
  return (
    <p>
      <button type="button" onClick={() => answer(true)}>
        Allow
      </button>{" "}
      <button type="button" onClick={() => answer(false)}>
        Deny
      </button>
    </p>
  )
}
