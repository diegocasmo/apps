import { OpenAPIHono } from "@hono/zod-openapi"
import { crossSiteProblem, problem, unauthenticatedProblem } from "./http"

// headers carries what the response must set, such as a renewed session cookie.
export type Authenticate = (
  headers: Headers,
) => Promise<{ userId: string | null; headers: Headers }>

export type ApiSettings = { appOrigin: string; authenticate: Authenticate }

// Handlers get only the caller's ID, and check ownership themselves.
export type ApiEnv = { Variables: { userId: string } }

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"])

function problemJson(body: ReturnType<typeof problem>, headers: Record<string, string> = {}) {
  return Response.json(body, {
    status: body.status,
    headers: {
      "Content-Type": "application/problem+json",
      "Cache-Control": "no-store",
      ...headers,
    },
  })
}

export function createApi({ appOrigin, authenticate }: ApiSettings) {
  const app = new OpenAPIHono<ApiEnv>().basePath("/api/v1")
  app.use(async (c, next) => {
    // SameSite=Lax still sends the cookie from sibling subdomains and other local ports, and a
    // JSON body is no guard either: only the exact origin proves the app's own page sent it.
    // Checked before the session is read, so a forged request can't renew it.
    const site = c.req.header("Sec-Fetch-Site")
    if (
      !safeMethods.has(c.req.method) &&
      c.req.header("Cookie") !== undefined &&
      (c.req.header("Origin") !== appOrigin || (site !== undefined && site !== "same-origin"))
    ) {
      return problemJson(crossSiteProblem)
    }

    const { userId, headers } = await authenticate(c.req.raw.headers)
    const cookies = headers.getSetCookie()
    if (!userId) {
      const response = problemJson(unauthenticatedProblem, { "WWW-Authenticate": "Bearer" })
      for (const cookie of cookies) response.headers.append("Set-Cookie", cookie)
      return response
    }
    c.set("userId", userId)
    await next()
    // c.header copies a handler's Response whose headers can't change, such as a redirect.
    for (const cookie of cookies) c.header("Set-Cookie", cookie, { append: true })
    // Every response holds one caller's data or session cookie, errors and 404s included.
    c.header("Cache-Control", "no-store")
  })
  return app
}
