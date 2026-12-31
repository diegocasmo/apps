"use client"
import { sendFromPage } from "@apps/api/browser"
import { createClient, organizationUpdate } from "@apps/api/client"
import { showApiError } from "@apps/api/form"
import { useApiQuery } from "@apps/api/query"
import { Button } from "@apps/ui/components/button"
import { FormError } from "@apps/ui/components/form-error"
import { TextField } from "@apps/ui/components/text-field"
import { zodResolver } from "@hookform/resolvers/zod"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"
import { useForm } from "react-hook-form"

const api = createClient(sendFromPage)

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
  const { data, error, errorUpdateCount, isFetching, refetch } = useApiQuery({
    queryKey: ["organizations"],
    call: () => api.listOrganizations(),
    // Fail at once, even offline, and offer a retry instead of waiting without a word.
    networkMode: "always",
    retry: false,
    // Another tab may have switched accounts, and a refresh here would put the new owner's
    // organization under the old owner's email.
    staleTime: Infinity,
  })
  const [retryHasFocus, setRetryHasFocus] = useState(false)
  return (
    <>
      <h2>Organization</h2>
      <output>
        {!data && !error && "Loading…"}
        {data?.items.length === 0 && "No organization found."}
      </output>
      {data?.items.map(({ id, name }, index) => (
        <NameForm key={id} id={id} savedName={name} takeFocus={retryHasFocus && index === 0} />
      ))}
      {/* A retry clears the error, and the button must stay to keep keyboard focus. */}
      {!data && errorUpdateCount > 0 && (
        <>
          {error && <FormError>{error.message}</FormError>}
          {/* Not a form action: React would hold back every other one, such as a failed sign-out. */}
          <Button
            disabled={isFetching}
            focusableWhenDisabled
            onFocus={() => setRetryHasFocus(true)}
            onBlur={() => setRetryHasFocus(false)}
            onClick={() => void refetch({ cancelRefetch: false })}
          >
            Try again
          </Button>
        </>
      )}
    </>
  )
}

type NameFormProps = { id: string; savedName: string; takeFocus: boolean }

function NameForm({ id, savedName, takeFocus }: NameFormProps) {
  const form = useForm({
    resolver: zodResolver(organizationUpdate),
    defaultValues: { name: savedName },
  })
  const { errors, isDirty, isSubmitSuccessful, isSubmitting } = form.formState

  // Not a form action: a slow save would hold back every other one, such as a failed sign-out.
  const save = form.handleSubmit(async (update) => {
    const { data, error } = await api.updateOrganization(id, update)
    if (error) return showApiError(form.setError, ["name"], error)
    // Not reset(data): the update's rule refuses the ID, so the next save would fail unseen.
    form.resetField("name", { defaultValue: data.name })
  })

  return (
    <form
      onSubmit={save}
      onChange={() => form.clearErrors("root")}
      noValidate
      className="grid w-full max-w-xs gap-3"
    >
      <TextField
        {...form.register("name")}
        label="Name"
        error={errors.name?.message}
        autoComplete="organization"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- Only takes over from "Try again", which is removed once the name loads
        autoFocus={takeFocus}
        readOnly={isSubmitting}
        required
      />
      <Button type="submit" disabled={isSubmitting} focusableWhenDisabled>
        Save
      </Button>
      <output>
        {isSubmitting && "Saving…"}
        {isSubmitSuccessful && !isDirty && !isSubmitting && "Saved."}
      </output>
      {errors.root?.api && !isSubmitting && <FormError>{errors.root.api.message}</FormError>}
    </form>
  )
}
