"use client"
import { createClient, organizationUpdate, type Result } from "@apps/api/client"
import { Button } from "@apps/ui/components/button"
import { FormError } from "@apps/ui/components/form-error"
import { TextField } from "@apps/ui/components/text-field"
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query"
import { type SubmitEvent, useRef, useState } from "react"

const api = createClient((path, init) => fetch(path, init))

async function whileSignedIn<T>(call: Promise<Result<T>>) {
  const result = await call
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
      <Organizations />
    </QueryClientProvider>
  )
}

function Organizations() {
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["organizations"],
    queryFn: () => whileSignedIn(api.listOrganizations()),
    // Offline, fail and offer a retry instead of waiting without a word.
    networkMode: "always",
    // Another tab may have switched accounts, and a refresh here would put the new owner's
    // organization under the old owner's email.
    staleTime: Infinity,
  })
  const items = data?.data?.items
  return (
    <>
      <h2>Organization</h2>
      <output>
        {!data && "Loading…"}
        {items?.length === 0 && "No organization found."}
      </output>
      {items?.map(({ id, name }) => (
        <NameForm key={id} id={id} savedName={name} />
      ))}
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

type SaveState = { saving?: boolean; saved?: boolean; invalid?: string; error?: string }

function NameForm({ id, savedName }: { id: string; savedName: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(savedName)
  const [{ saving, saved, invalid, error }, setState] = useState<SaveState>({})

  // Not a form action: a slow save would hold back every other one, such as a failed sign-out.
  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const parsed = organizationUpdate.safeParse({ name })
    if (!parsed.success) {
      setState({ invalid: parsed.error.issues.map((issue) => issue.message).join(" ") })
      input.current?.focus()
      return
    }
    setState({ saving: true })
    const result = await whileSignedIn(api.updateOrganization(id, parsed.data))
    if (result.error) return setState({ error: result.error.detail })
    setName(result.data.name)
    setState({ saved: true })
  }

  return (
    <form onSubmit={save} noValidate className="grid w-full max-w-xs gap-3">
      <TextField
        ref={input}
        label="Name"
        error={invalid}
        name="name"
        autoComplete="organization"
        value={name}
        onChange={(event) => {
          setName(event.target.value)
          setState({})
        }}
        readOnly={saving}
        required
      />
      <Button type="submit" disabled={saving} focusableWhenDisabled>
        Save
      </Button>
      <output>{saved && "Saved."}</output>
      {error && <FormError>{error}</FormError>}
    </form>
  )
}
