import { z } from "zod"

const postgresError = z.object({
  cause: z.object({ code: z.string(), constraint: z.string().optional() }),
})

export function isUniqueViolation(error: unknown, constraint?: string) {
  const parsed = postgresError.safeParse(error)
  return (
    parsed.success &&
    parsed.data.cause.code === "23505" &&
    (constraint === undefined || parsed.data.cause.constraint === constraint)
  )
}
