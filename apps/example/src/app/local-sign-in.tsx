"use client"
import { localSignInBody } from "@apps/auth/local-sign-in-body"
import { FormError } from "@apps/ui/components/form-error"
import { SubmitButton } from "@apps/ui/components/submit-button"
import { TextField } from "@apps/ui/components/text-field"
// oxlint-disable-next-line no-restricted-imports -- Only in development, where the form keeps the submitted email on failure.
import { useActionState } from "react"
import { authClient } from "../auth-client"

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

export default function LocalSignIn() {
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
