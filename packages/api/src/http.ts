import { z } from "zod"

const statusTitles = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
  500: "Internal Server Error",
} as const

type ProblemStatus = keyof typeof statusTitles

// RFC 9457 with the default type, about:blank: the status alone says what went wrong.
const problemDetails = z
  .looseObject({
    title: z.string(),
    status: z.int(),
    detail: z.string(),
  })
  .meta({ id: "Problem" })

// Write detail as the next step that lets the caller, often an agent, recover.
export const problem = <S extends ProblemStatus>(status: S, detail: string) => ({
  title: statusTitles[status],
  status,
  detail,
})

// Every response holds one owner's data, and shared caches only skip responses to
// requests with an Authorization header, not cookie-authenticated ones.
export const noStore = z.object({ "Cache-Control": z.literal("no-store") })

// RFC 6750 §3: the error tells a client its token failed, so it can refresh it.
export type BearerError = "invalid_token"
export const bearerChallenge = (error?: BearerError) =>
  error ? `Bearer realm="api", error="${error}"` : 'Bearer realm="api"'

export const problemResponse = (
  description: string,
  example: ReturnType<typeof problem>,
  headers: Record<string, z.ZodType> = {},
) => ({
  description,
  headers: noStore.extend(headers),
  content: { "application/problem+json": { schema: problemDetails, example } },
})

export const unauthenticatedProblem = problem(
  401,
  "Sign in, or send a valid Bearer token in the Authorization header.",
)

export const crossSiteProblem = problem(
  403,
  "Send writes that carry cookies from this app's own origin. With a Bearer token, omit the Cookie header.",
)
