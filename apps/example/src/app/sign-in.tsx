"use client"
import { isDevelopment } from "@apps/auth/development"
import { localSignInBody } from "@apps/auth/local-sign-in-body"
import { FormError } from "@apps/ui/components/form-error"
import { SubmitButton } from "@apps/ui/components/submit-button"
import { TextField } from "@apps/ui/components/text-field"
import { useActionState } from "react"
import { authClient } from "../auth-client"

async function signInWithGoogle() {
  const { error } = await authClient.signIn
    .social({
      provider: "google",
      callbackURL: "/app",
      // Keeps a client's pending approval in the address, so a retry still resumes it.
      errorCallbackURL: `/app${location.search}`,
    })
    .catch(() => ({ error: { message: undefined } }))
  return error ? (error.message ?? "Sign-in failed.") : undefined
}

async function signOutHere() {
  const { error } = await authClient.signOut().catch(() => ({ error: { message: undefined } }))
  if (error) return error.message ?? "Sign-out failed."
  location.replace("/app")
  return undefined
}

type LocalSignInState = { email: string; invalid?: string; error?: string }

async function signInLocally(_: LocalSignInState, form: FormData): Promise<LocalSignInState> {
  const typed = form.get("email")
  const parsed = localSignInBody.safeParse({ email: typed })
  if (!parsed.success) {
    const invalid = parsed.error.issues.map((issue) => issue.message).join(" ")
    return { email: typeof typed === "string" ? typed : "", invalid }
  }
  const { email } = parsed.data
  const { data, error } = await authClient
    .$fetch<{ redirect?: boolean }>("/sign-in/local", { method: "POST", body: { email } })
    .catch(() => ({ data: null, error: { message: undefined } }))
  if (error) return { email, error: error.message ?? "Sign-in failed." }
  if (!data?.redirect) location.replace("/app")
  return { email }
}

function LocalSignIn() {
  const [state, action] = useActionState(signInLocally, { email: "dev@example.test" })
  return (
    <form action={action} className="grid w-full max-w-xs gap-3">
      <TextField
        label="Email"
        error={state.invalid}
        name="email"
        type="email"
        autoComplete="email"
        defaultValue={state.email}
        required
      />
      <SubmitButton variant="outline">Sign in locally</SubmitButton>
      {state.error && <FormError>{state.error}</FormError>}
    </form>
  )
}

function GoogleSignIn() {
  const [error, action] = useActionState(signInWithGoogle, undefined)
  return (
    <form action={action}>
      <SubmitButton>Sign in with Google</SubmitButton>
      {error && <FormError>{error}</FormError>}
    </form>
  )
}

function SignOut() {
  const [error, action] = useActionState(signOutHere, undefined)
  return (
    <form action={action}>
      <SubmitButton variant="outline">Sign out</SubmitButton>
      {error && <FormError>{error}</FormError>}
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
    <>
      <p>Signed in as {email}.</p>
      <SignOut />
    </>
  )
}
