"use client"
import { FormError } from "@apps/ui/components/form-error"
import { SubmitButton } from "@apps/ui/components/submit-button"
import { useRouter } from "next/navigation"
import { useActionState } from "react"
import { authClient } from "../auth-client"

export function Disconnect({ clientId }: { clientId: string }) {
  const router = useRouter()
  const [error, action] = useActionState(async () => {
    const { error } = await authClient
      .$fetch("/connections/disconnect", { method: "POST", body: { clientId } })
      .catch(() => ({ error: { message: undefined } }))
    if (error) return error.message ?? "Disconnect failed."
    router.refresh()
    return undefined
  }, undefined)
  return (
    <form action={action}>
      <SubmitButton variant="outline">Disconnect</SubmitButton>
      {error && <FormError>{error}</FormError>}
    </form>
  )
}
