"use client"
import { createClient } from "@apps/api/client"
import { Button } from "@apps/ui/components/button"
import { FormError } from "@apps/ui/components/form-error"
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query"
import { useState } from "react"

const api = createClient((path, init) => fetch(path, init))

async function loadOrganizations() {
  const result = await api.listOrganizations()
  if (result.error?.status !== 401) return result
  // The session ended elsewhere, and a reload drops everything this page still shows.
  location.reload()
  return new Promise<never>(() => {})
}

export function Organization() {
  // Not shared: a cache that outlives this component would show the next owner this one's data.
  const [client] = useState(() => new QueryClient())
  return (
    <QueryClientProvider client={client}>
      <Names />
    </QueryClientProvider>
  )
}

function Names() {
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["organizations"],
    queryFn: loadOrganizations,
    // Offline, fail and offer a retry instead of waiting without a word.
    networkMode: "always",
    // Another tab may have switched accounts, and a refresh here would put the new owner's
    // organization under the old owner's email.
    staleTime: Infinity,
  })
  const names = data?.data?.items.map(({ name }) => name).join(", ")
  return (
    <>
      <h2>Organization</h2>
      <output>
        {!data && "Loading…"}
        {names === "" ? "No organization found." : names}
      </output>
      {data?.error && (
        <>
          {!isFetching && <FormError>{data.error.detail}</FormError>}
          {/* Not a form action: React would hold back every other one, such as a failed sign-out. */}
          <Button
            disabled={isFetching}
            focusableWhenDisabled
            onClick={() => void refetch({ cancelRefetch: false })}
          >
            Try again
          </Button>
        </>
      )}
    </>
  )
}
