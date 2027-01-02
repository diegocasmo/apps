"use client"
import { localSignInBody } from "@apps/auth/local-sign-in-body"
import { Button } from "@apps/ui/components/button"
import { FormError } from "@apps/ui/components/form-error"
import { TextField } from "@apps/ui/components/text-field"
import { useState, type SubmitEvent } from "react"
import { authClient } from "../auth-client"
import { useAuthMutation } from "./use-auth-mutation"

export default function LocalSignIn() {
  const [invalid, setInvalid] = useState<string>()
  const { run, isPending, error, submittedAt } = useAuthMutation({
    request: (email: string) =>
      authClient.$fetch<{ redirect?: boolean }>("/sign-in/local", {
        method: "POST",
        body: { email },
      }),
    failure: "Sign-in failed.",
    onSuccess(data) {
      if (!data?.redirect) location.replace("/app")
    },
  })

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const parsed = localSignInBody.safeParse({ email: form.get("email") })
    if (!parsed.success) {
      setInvalid(parsed.error.issues.map((issue) => issue.message).join(" "))
      return
    }
    setInvalid(undefined)
    run(parsed.data.email)
  }

  return (
    <form method="post" onSubmit={submit} className="grid w-full max-w-xs gap-3">
      <TextField
        label="Email"
        error={invalid}
        name="email"
        type="email"
        autoComplete="email"
        defaultValue="dev@example.test"
        readOnly={isPending}
        required
      />
      <Button type="submit" variant="outline" disabled={isPending} focusableWhenDisabled>
        Sign in locally
      </Button>
      {!invalid && error && <FormError key={submittedAt}>{error.message}</FormError>}
    </form>
  )
}
