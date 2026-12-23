import type { z } from "zod"
import { apiPath, type Problem, problemDetails } from "./http"
import { organization, organizationList, organizationUpdate } from "./organization-schemas"

export { organizationUpdate }

// Makes the HTTP call as one caller: a browser's fetch sends the session cookie, and a server
// passes a function bound to the caller it verified.
export type Send = (path: string, init: RequestInit) => Response | Promise<Response>

// Without a status the API gave no usable answer, so a write may or may not have happened.
export type ApiError = {
  status?: number
  detail: string
  errors?: Problem["errors"]
  cause?: unknown
}
export type Result<T> = { data: T; error?: undefined } | { data?: undefined; error: ApiError }

export async function request<S extends z.ZodType>(
  send: Send,
  schema: S,
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  segments: string[],
  body?: object,
): Promise<Result<z.output<S>>> {
  try {
    // URLs drop these even when encoded, so the call would reach another operation.
    if (segments.some((segment) => ["", ".", ".."].includes(segment))) {
      throw new TypeError("A path segment is empty or only dots")
    }
    const response = await send(`${apiPath}/${segments.map(encodeURIComponent).join("/")}`, {
      method,
      ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    })
    const answer: unknown = await response.json()
    if (response.ok) return { data: schema.parse(answer) }
    const { detail, errors } = problemDetails.parse(answer)
    return { error: { status: response.status, detail, errors } }
  } catch (cause) {
    const next = method === "GET" ? "Try again." : "Check whether it was saved, then try again."
    return { error: { detail: `The API gave no usable answer. ${next}`, cause } }
  }
}

export const createClient = (send: Send) => ({
  listOrganizations: () => request(send, organizationList, "GET", ["organizations"]),
  getOrganization: (id: string) => request(send, organization, "GET", ["organizations", id]),
  updateOrganization: (id: string, update: z.input<typeof organizationUpdate>) =>
    request(send, organization, "PUT", ["organizations", id], update),
})

// TanStack Query counts a returned error as a success, so its functions must throw.
export async function orThrow<T>(call: Promise<Result<T>>) {
  const { data, error } = await call
  if (error) throw new Error(error.detail, { cause: error })
  return data
}
