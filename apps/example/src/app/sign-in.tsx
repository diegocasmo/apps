"use client"
import { isDevelopment } from "@apps/auth/development"
import { localSignInBody } from "@apps/auth/local-sign-in-body"
import { useActionState } from "react"
import { authClient } from "../auth-client"

async function signInWithGoogle() {
  const { error } = await authClient.signIn
    .social({ provider: "google", callbackURL: "/" })
    .catch(() => ({ error: { message: undefined } }))
  return error ? (error.message ?? "Sign-in failed.") : undefined
}

async function signOutHere() {
  const { error } = await authClient.signOut().catch(() => ({ error: { message: undefined } }))
  if (error) return error.message ?? "Sign-out failed."
  location.reload()
  return undefined
}

type LocalSignInState = { email: string; error?: string }

async function signInLocally(_: LocalSignInState, form: FormData): Promise<LocalSignInState> {
  const typed = form.get("email")
  const parsed = localSignInBody.safeParse({ email: typed })
  if (!parsed.success) {
    const error = parsed.error.issues.map((issue) => issue.message).join(" ")
    return { email: typeof typed === "string" ? typed : "", error }
  }
  const { email } = parsed.data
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

function GoogleSignIn() {
  const [error, action, pending] = useActionState(signInWithGoogle, undefined)
  return (
    <form action={action}>
      <button type="submit" disabled={pending}>
        Sign in with Google
      </button>
      {error && <span role="alert"> {error}</span>}
    </form>
  )
}

function SignOut() {
  const [error, action, pending] = useActionState(signOutHere, undefined)
  return (
    <form action={action} style={{ display: "inline" }}>
      <button type="submit" disabled={pending}>
        Sign out
      </button>
      {error && <span role="alert"> {error}</span>}
    </form>
  )
}

export function SignIn({ email }: { email: string | undefined }) {
  if (!email) {
    return (
      <>
        <GoogleSignIn />
        {isDevelopment() && <LocalSignIn />}
      </>
    )
  }
  return (
    <div>
      Signed in as {email}. <SignOut />
    </div>
  )
}
