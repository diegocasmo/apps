"use client"
import { isDevelopment } from "@apps/auth/development"
import { useActionState } from "react"
import { z } from "zod"
import { authClient } from "../auth-client"

const { signIn, signOut } = authClient

type LocalSignInState = { email: string; error?: string }

async function signInLocally(_: LocalSignInState, form: FormData): Promise<LocalSignInState> {
  const email = z.string().parse(form.get("email"))
  const { data, error } = await authClient
    .$fetch<{ redirect?: boolean }>("/sign-in/local", { method: "POST", body: { email } })
    .catch(() => ({ data: null, error: { message: undefined } }))
  if (error) return { email, error: error.message ?? "Sign-in failed." }
  if (!data?.redirect) location.reload()
  return { email }
}

function LocalSignIn() {
  const [state, action, pending] = useActionState(signInLocally, { email: "dev@example.test" })
  return (
    <form action={action}>
      <fieldset disabled={pending}>
        <input name="email" type="email" aria-label="Email" defaultValue={state.email} required />{" "}
        <button type="submit">Sign in locally</button>
      </fieldset>
      {state.error && <span role="alert"> {state.error}</span>}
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
