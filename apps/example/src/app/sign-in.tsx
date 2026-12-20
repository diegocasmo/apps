"use client"
import { isDevelopment } from "@apps/auth/development"
import { useState } from "react"
import { authClient } from "../auth-client"

const { signIn, signOut } = authClient

function LocalSignIn() {
  const [error, setError] = useState<string>()
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault()
        const email = new FormData(event.currentTarget).get("email") as string
        const { data, error } = await authClient
          .$fetch<{ redirect?: boolean }>("/sign-in/local", { method: "POST", body: { email } })
          .catch(() => ({ data: null, error: { message: undefined } }))
        if (error) setError(error.message ?? "Sign-in failed.")
        else if (!data?.redirect) location.reload()
      }}
    >
      <input
        name="email"
        type="email"
        aria-label="Email"
        defaultValue="dev@example.test"
        required
      />{" "}
      <button type="submit">Sign in locally</button>
      {error && <span role="alert"> {error}</span>}
    </form>
  )
}

export function SignIn({ email }: { email: string | undefined }) {
  if (!email) {
    return (
      <>
        <p>
          <button
            type="button"
            onClick={() => signIn.social({ provider: "google", callbackURL: "/" })}
          >
            Sign in with Google
          </button>
        </p>
        {isDevelopment() && <LocalSignIn />}
      </>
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
