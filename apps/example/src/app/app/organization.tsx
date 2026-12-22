"use client"
import { createClient } from "@apps/api/client"
import { FormError } from "@apps/ui/components/form-error"
import { SubmitButton } from "@apps/ui/components/submit-button"
import { useEffect, useState } from "react"

const api = createClient((path, init) => fetch(path, init))
type State = Awaited<ReturnType<typeof api.listOrganizations>> | undefined

async function loadOrganizations(): Promise<State> {
  const result = await api.listOrganizations()
  if (result.error?.status !== 401) return result
  // The session ended elsewhere, and a reload drops everything this page still shows.
  location.reload()
  return undefined
}

export function Organization() {
  const [state, setState] = useState<State>()
  // Not a transition: React would hold back every other one, such as a failed sign-out, until
  // the API answers.
  useEffect(() => void loadOrganizations().then(setState), [])
  const names = state?.data?.items.map(({ name }) => name).join(", ")
  return (
    <>
      <h2>Organization</h2>
      <output>
        {!state && "Loading…"}
        {names === "" ? "No organization found." : names}
      </output>
      {state?.error && (
        <form action={async () => setState(await loadOrganizations())}>
          <FormError>{state.error.detail}</FormError>
          <SubmitButton>Try again</SubmitButton>
        </form>
      )}
    </>
  )
}
