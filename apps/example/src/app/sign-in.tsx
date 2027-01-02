"use client"
import Image from "next/image"
import { lazy } from "react"
import { authClient } from "../auth-client"
import { AuthButton } from "./auth-button"
import googleG from "./google-g.png"

function signInWithGoogle() {
  return authClient.signIn.social({
    provider: "google",
    callbackURL: "/app",
    // Keeps a client's pending approval in the address, so a retry still resumes it.
    errorCallbackURL: `/app${location.search}`,
  })
}

// Only this literal, written here, keeps the form's file out of a production build.
const LocalSignIn =
  // oxlint-disable-next-line node/no-process-env
  process.env.NODE_ENV === "development" ? lazy(() => import("./local-sign-in")) : undefined

export function SignIn() {
  return (
    <>
      {/* Google's colors, not ours: https://developers.google.com/identity/branding-guidelines */}
      <AuthButton
        request={signInWithGoogle}
        failure="Sign-in failed."
        variant="default"
        className="gap-2.5 border-[light-dark(#747775,#8e918f)] bg-[light-dark(#fff,#131314)] px-3 text-sm text-[light-dark(#1f1f1f,#e3e3e3)] data-disabled:bg-[light-dark(#fff,#131314)]"
      >
        <Image src={googleG} alt="" width={20} height={20} />
        Sign in with Google
      </AuthButton>
      {LocalSignIn && <LocalSignIn />}
    </>
  )
}
