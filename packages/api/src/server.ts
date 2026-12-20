import { OpenAPIHono } from "@hono/zod-openapi"
import { methodNotAllowed } from "hono/method-not-allowed"
import { z } from "zod"
import { crossSiteProblem, problem, unauthenticatedProblem } from "./http"
import { getOrganization, listOrganizations, organizationNotFound } from "./organizations"
import { type Db, ownedOrganizations } from "./owned-organizations"

export { ownedOrganizations }

// headers carries what the response must set, such as a renewed session cookie.
export type Authenticate = (
  headers: Headers,
) => Promise<{ userId: string | null; headers: Headers }>

// db is a function so building the app never connects: Next imports the route at build time.
export type ApiSettings = { appOrigin: string; authenticate: Authenticate; db: () => Db }

// Handlers get only the caller's ID, and check ownership themselves.
export type ApiEnv = { Variables: { userId: string } }

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"])

const problemHeaders = { "Content-Type": "application/problem+json", "Cache-Control": "no-store" }

function problemJson(body: ReturnType<typeof problem>, headers: Record<string, string> = {}) {
  return Response.json(body, { status: body.status, headers: { ...problemHeaders, ...headers } })
}

export function createApi({ appOrigin, authenticate, db }: ApiSettings) {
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
      // RFC 6750 §3: the error tells a client its token failed, so it can refresh it.
      const challenge = c.req.header("Authorization")
        ? 'Bearer realm="api", error="invalid_token"'
        : 'Bearer realm="api"'
      const response = problemJson(unauthenticatedProblem, { "WWW-Authenticate": challenge })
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

  // Allow lists the methods served now, so it grows as operations are added.
  app.use(
    methodNotAllowed({
      app,
      onMethodNotAllowed: (_, methods) =>
        problemJson(problem(405, `Use ${methods.join(", ")} on this path.`), {
          Allow: methods.join(", "),
        }),
    }),
  )

  app.notFound(() =>
    problemJson(problem(404, "Nothing is served at this path. Check it against the API's paths.")),
  )

  app.onError((error) => {
    // Only the name: a database error's message carries its query and values.
    console.error("API request failed:", error.name)
    return problemJson(problem(500, "The request failed on our side. Try again later."))
  })

  app.openapi(listOrganizations, async (c) => {
    const items = await ownedOrganizations(db(), c.get("userId"))
    return c.json({ items }, 200)
  })

  app.openapi(getOrganization, async (c) => {
    const { id } = c.req.valid("param")
    // Postgres rejects a malformed UUID with an error, and it must look like any ID that isn't yours.
    const [found] = z.uuid().safeParse(id).success
      ? await ownedOrganizations(db(), c.get("userId"), id)
      : []
    return found ? c.json(found, 200) : c.json(organizationNotFound, 404, problemHeaders)
  })

  return app
}
