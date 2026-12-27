import { z } from "zod"

export const apiPath = "/api/v1"
export const openapiPath = `${apiPath}/openapi.json`

const statusTitles = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  413: "Content Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
  500: "Internal Server Error",
} as const

type ProblemStatus = keyof typeof statusTitles

// RFC 9457 with the default type, about:blank: the status alone says what went wrong.
export const problemDetails = z
  .looseObject({
    title: z.string(),
    status: z.int(),
    detail: z.string(),
    errors: z
      .array(
        z.looseObject({
          detail: z.string(),
          pointer: z.string().meta({
            description: "JSON Pointer to the part of the body that breaks a rule.",
            example: "#/name",
          }),
        }),
      )
      .optional(),
  })
  .meta({ id: "Problem" })

export type Problem = z.infer<typeof problemDetails>

// Write detail as the next step that lets the caller, often an agent, recover.
export const problem = <S extends ProblemStatus>(status: S, detail: string) => ({
  title: statusTitles[status],
  status,
  detail,
})

// Every response holds one owner's data, and shared caches only skip responses to
// requests with an Authorization header, not cookie-authenticated ones.
export const noStore = z.object({ "Cache-Control": z.literal("no-store") })

export type BearerError = "invalid_token"
export const bearerChallenge = (error?: BearerError) =>
  error ? `Bearer realm="api", error="${error}"` : 'Bearer realm="api"'

export const problemResponse = (
  description: string,
  example: Problem,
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

export const malformedBodyProblem = problem(400, "Send the body as one valid JSON object.")

export const unsupportedMediaTypeProblem = problem(
  415,
  "Send the body with Content-Type: application/json.",
)

export const maxBodyKiB = 100
export const tooLargeProblem = problem(413, `Send a body of at most ${maxBodyKiB} KiB.`)

export const serverErrorProblem = problem(500, "The request failed on our side. Try again later.")

export const crossSiteProblem = problem(
  403,
  "Send writes that carry cookies from this app's own origin. With a Bearer token, omit the Cookie header.",
)
