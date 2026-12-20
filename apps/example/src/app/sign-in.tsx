"use client"
import { authClient } from "../auth-client"

const { signIn, signOut } = authClient

export function SignIn({ email }: { email: string | undefined }) {
  if (!email) {
    return (
      <p>
        <button
          type="button"
          onClick={() => signIn.social({ provider: "google", callbackURL: "/" })}
        >
          Sign in with Google
        </button>
      </p>
    )
  }
  return (
    <p>
      Signed in as {email}.{" "}
      <button type="button" onClick={() => signOut().then(() => location.reload())}>
        Sign out
      </button>
    </p>
  )
}
