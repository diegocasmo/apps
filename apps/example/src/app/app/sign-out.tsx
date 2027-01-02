"use client"
import { useState } from "react"
import { authClient } from "../../auth-client"
import { AuthButton } from "../auth-button"

export function SignOut({ email }: { email: string }) {
  const [leaving, setLeaving] = useState(false)
  return (
    <>
      <p>Signed in as {email}.</p>
      <AuthButton
        request={() => authClient.signOut()}
        failure="Sign-out failed."
        disabled={leaving}
        onSuccess={() => {
          location.replace("/app")
          setLeaving(true)
        }}
      >
        Sign out
      </AuthButton>
    </>
  )
}
