"use client"
import { FormError } from "@apps/ui/components/form-error"
import { SubmitButton } from "@apps/ui/components/submit-button"
import Image from "next/image"
import { lazy, useActionState } from "react"
import { authClient } from "../auth-client"
import googleG from "./google-g.png"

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

// Only this literal, written here, keeps the form's file out of a production build.
const LocalSignIn =
  // oxlint-disable-next-line node/no-process-env
  process.env.NODE_ENV === "development" ? lazy(() => import("./local-sign-in")) : undefined

function GoogleSignIn() {
  const [error, action] = useActionState(signInWithGoogle, undefined)
  return (
    <form action={action}>
      {/* Google's colors, not ours: https://developers.google.com/identity/branding-guidelines */}
      <SubmitButton className="gap-2.5 border-[light-dark(#747775,#8e918f)] bg-[light-dark(#fff,#131314)] px-3 text-sm text-[light-dark(#1f1f1f,#e3e3e3)] data-disabled:bg-[light-dark(#fff,#131314)]">
        <Image src={googleG} alt="" width={20} height={20} />
        Sign in with Google
      </SubmitButton>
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
        {LocalSignIn && <LocalSignIn />}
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
