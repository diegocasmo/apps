import { OpenAPIHono, type RouteConfig } from "@hono/zod-openapi"
import { HTTPException } from "hono/http-exception"
import { methodNotAllowed } from "hono/method-not-allowed"
import { routePath } from "hono/route"
import { z } from "zod"
import { bufferBody } from "./body"
import {
  apiPath,
  type BearerError,
  bearerChallenge,
  crossSiteProblem,
  malformedBodyProblem,
  openapiPath,
  problem,
  type Problem,
  problemDetails,
  serverErrorProblem,
  unauthenticatedProblem,
  unsupportedMediaTypeProblem,
} from "./http"
import {
  getOrganization,
  listOrganizations,
  organizationNotFound,
  updateOrganization,
} from "./organizations"
import { type Db, ownedOrganizations, updateOwnedOrganization } from "./owned-organizations"
import { steps } from "./steps"

export { bufferBody, ownedOrganizations }

// headers carries what the response must set, such as a renewed session cookie.
export type Authenticate = (
  headers: Headers,
) => Promise<{ userId: string | null; headers: Headers; error?: BearerError }>

// db is a function so building the app never connects: Next imports the route at build time.
export type ApiSettings = {
  title: string
  appOrigin: string
  authenticate: Authenticate
  db: () => Db
}

// Handlers get only the caller's ID, and check ownership themselves. Server code that already
// verified the caller, such as /mcp, passes it as fetch's second argument, which no HTTP request
// can set. A route that serves HTTP must pass only the request.
export type ApiEnv = {
  Bindings: { userId?: string } | undefined
  Variables: { userId: string }
}

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"])

// RFC 6901 gives these two characters a meaning in a pointer.
const pointerKey = (key: string) => key.replaceAll("~", "~0").replaceAll("/", "~1")

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("")

const problemHeaders = { "Content-Type": "application/problem+json", "Cache-Control": "no-store" }

function problemJson(body: Problem, headers: Record<string, string> = {}) {
  return Response.json(body, { status: body.status, headers: { ...problemHeaders, ...headers } })
}

const invalidResponse = z.object({
  content: z.object({ "application/problem+json": z.object({ example: problemDetails }) }),
})

function invalidProblems(routes: RouteConfig[]) {
  return new Map<string, Problem>(
    routes.flatMap((route) =>
      route.request?.body
        ? [
            [
              `${route.method.toUpperCase()} ${apiPath}${route.path.replaceAll(/{([^}]+)}/g, ":$1")}`,
              invalidResponse.parse(route.responses[422]).content["application/problem+json"]
                .example,
            ] as const,
          ]
        : [],
    ),
  )
}

export function createApi({ title, appOrigin, authenticate, db }: ApiSettings) {
  let invalid: ReturnType<typeof invalidProblems> | undefined
  const app = new OpenAPIHono<ApiEnv>({
    defaultHook: (result, c) => {
      if (result.success) return
      const operation = `${c.req.method} ${routePath(c)}`
      const problem = invalid?.get(operation)
      if (!problem) throw new Error(`No 422 problem for ${operation}`)
      // The pointers are into the body.
      if (result.target !== "json") return problemJson(problem)
      const errors = result.error.issues.map(({ message, path }) => ({
        detail: message,
        pointer: ["#", ...path.map((key) => encodeURIComponent(pointerKey(String(key))))].join("/"),
      }))
      return problemJson({ ...problem, errors })
    },
  }).basePath(apiPath)
  app.openAPIRegistry.registerComponent("securitySchemes", "bearer", {
    type: "http",
    scheme: "bearer",
    description:
      "An access token from the oauth2 scheme. Pages on this app's own origin send their " +
      "session cookie instead.",
  })
  app.openAPIRegistry.registerComponent("securitySchemes", "oauth2", {
    type: "oauth2",
    description:
      "Use PKCE (S256) as the public client `direct`, with the redirect " +
      "`http://127.0.0.1:<any port>/callback`.",
    flows: {
      authorizationCode: {
        authorizationUrl: "/api/auth/oauth2/authorize",
        tokenUrl: "/api/auth/oauth2/token",
        refreshUrl: "/api/auth/oauth2/token",
        scopes: { api: "Call this API", offline_access: "Renew access with a refresh token" },
      },
    },
  })

  let document: Promise<{ body: string; etag: string }> | undefined
  app.use(async (c, next) => {
    // The contract is public, so only this exact path and its reads skip the gate.
    if (c.req.path === openapiPath && (c.req.method === "GET" || c.req.method === "HEAD")) {
      return next()
    }
    // Built on the first request, once the app has added its own operations, so a body
    // without a documented 422 fails every request instead of only an invalid one.
    invalid ??= invalidProblems(
      app.openAPIRegistry.definitions.flatMap((d) => (d.type === "route" ? [d.route] : [])),
    )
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

    const buffered = await bufferBody(c.req.raw)
    if (!(buffered instanceof Request)) return problemJson(buffered)
    c.req.raw = buffered

    const { userId, headers, error } = c.env?.userId
      ? { userId: c.env.userId, headers: new Headers() }
      : await authenticate(c.req.raw.headers)
    const cookies = headers.getSetCookie()
    if (!userId) {
      const response = problemJson(unauthenticatedProblem, {
        "WWW-Authenticate": bearerChallenge(error),
      })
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
    // Hono throws these while reading the body, before the route's own validation.
    if (error instanceof HTTPException && error.status === 400) {
      return problemJson(malformedBodyProblem)
    }
    if (error instanceof HTTPException && error.status === 415) {
      return problemJson(unsupportedMediaTypeProblem)
    }
    // Only the name: a database error's message carries its query and values.
    console.error("API request failed:", error.name)
    return problemJson(serverErrorProblem)
  })

  app.get("/openapi.json", async (c) => {
    // Built on the first request, once the app has added its own operations.
    document ??= (async () => {
      const generated = app.getOpenAPI31Document({
        openapi: "3.1.0",
        info: { title, version: "1", description: steps(appOrigin) },
        servers: [{ url: apiPath }],
        security: [{ bearer: [] }, { oauth2: ["api"] }],
      })
      const paths = Object.fromEntries(
        Object.entries(generated.paths ?? {}).map(([path, item]) => [
          path.slice(apiPath.length),
          item,
        ]),
      )
      const body = JSON.stringify({ ...generated, paths }, null, 2) + "\n"
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body))
      return { body, etag: `"${hex(digest)}"` }
    })()
    const { body, etag } = await document
    const headers = {
      "Cache-Control": "no-cache",
      ETag: etag,
      "Access-Control-Allow-Origin": "*",
    }
    if (c.req.header("If-None-Match") === etag) return c.body(null, 304, headers)
    return c.body(body, 200, { ...headers, "Content-Type": "application/json" })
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

  app.openapi(updateOrganization, async (c) => {
    const { id } = c.req.valid("param")
    const { name } = c.req.valid("json")
    const [updated] = z.uuid().safeParse(id).success
      ? await updateOwnedOrganization(db(), c.get("userId"), id, name)
      : []
    return updated ? c.json(updated, 200) : c.json(organizationNotFound, 404, problemHeaders)
  })

  return app
}
