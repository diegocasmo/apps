import { z } from "zod";

const statusTitles = {
  400: "Bad Request",
  401: "Unauthorized",
  404: "Not Found",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
} as const;

type ProblemStatus = keyof typeof statusTitles;

// RFC 9457 with the default type, about:blank: the status alone says what went wrong,
// and detail tells the caller, often an agent, how to recover.
const problemDetails = z
  .looseObject({
    title: z.string(),
    status: z.int(),
    detail: z.string(),
  })
  .meta({ id: "Problem" });

export const problem = (status: ProblemStatus, detail: string) => ({
  title: statusTitles[status],
  status,
  detail,
});

export const noStore = z.object({ "Cache-Control": z.literal("no-store") });

export const problemResponse = (
  description: string,
  example: ReturnType<typeof problem>,
  headers: Record<string, z.ZodType> = {},
) => ({
  description,
  headers: noStore.extend(headers),
  content: { "application/problem+json": { schema: problemDetails, example } },
});
