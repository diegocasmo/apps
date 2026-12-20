"use client"
import { useRouter } from "next/navigation"
import { useActionState } from "react"
import { authClient } from "../auth-client"

export function Disconnect({ clientId }: { clientId: string }) {
  const router = useRouter()
  const [error, action, pending] = useActionState(async () => {
    const { error } = await authClient
      .$fetch("/connections/disconnect", { method: "POST", body: { clientId } })
      .catch(() => ({ error: { message: undefined } }))
    if (error) return error.message ?? "Disconnect failed."
    router.refresh()
    return undefined
  }, undefined)
  return (
    <form action={action} style={{ display: "inline" }}>
      <button type="submit" disabled={pending}>
        Disconnect
      </button>
      {error && <span role="alert"> {error}</span>}
    </form>
  )
}
