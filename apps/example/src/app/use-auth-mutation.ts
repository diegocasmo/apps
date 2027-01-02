import { QueryClient, useMutation } from "@tanstack/react-query"
import { useState } from "react"

export type AuthMutationOptions<Input = void, Data = unknown> = {
  request: (input: Input) => Promise<{ error: { message?: string } | null; data?: Data | null }>
  failure: string
  onSuccess?: (data: Data | null | undefined) => void
}

export function useAuthMutation<Input = void, Data = unknown>({
  request,
  failure,
  onSuccess,
}: AuthMutationOptions<Input, Data>) {
  const [client] = useState(() => new QueryClient())
  const { mutate, isPending, isSuccess, error, submittedAt } = useMutation(
    {
      networkMode: "always",
      mutationFn: async (input: Input) => {
        const { data, error } = await request(input).catch(() => {
          throw new Error(failure)
        })
        if (error) throw new Error(error.message || failure)
        return data
      },
      onSuccess,
    },
    client,
  )

  function run(input: Input) {
    // A second click can arrive before isPending renders. Each action has its own client.
    if (!client.isMutating()) mutate(input)
  }

  return { run, isPending, isSuccess, error, submittedAt }
}
