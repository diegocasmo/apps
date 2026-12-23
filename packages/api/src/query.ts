// oxlint-disable-next-line no-restricted-imports -- This is the wrapper the rule points to.
import { useQuery, type UseQueryOptions } from "@tanstack/react-query"
import type { Result } from "./client"

type Options<T> = Omit<UseQueryOptions<T>, "queryFn"> & { call: () => Promise<Result<T>> }

export function useApiQuery<T>({ call, ...options }: Options<T>) {
  return useQuery({
    ...options,
    queryFn: async () => {
      const { data, error } = await call()
      // TanStack Query counts a returned error as a success.
      if (error) throw new Error(error.detail, { cause: error })
      return data
    },
  })
}
