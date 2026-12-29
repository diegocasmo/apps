import { createHash } from "node:crypto"
import { servedPaths } from "@apps/auth"
import { assert, expect, test } from "vitest"
import { z } from "zod"
import { GET, POST } from "./app/api/v1/[...path]/route"
import { GET as getCatalog } from "./app/.well-known/api-catalog/route"
import { GET as getMcpResource } from "./app/.well-known/oauth-protected-resource/mcp/route"
import { GET as getBundle } from "./app/docs/redoc.js/route"
import { GET as getDocs } from "./app/docs/route"
import { GET as getLlmsTxt } from "./app/llms.txt/route"
import { api } from "./api"
import { env } from "./env"

const url = `${env.appOrigin}/api/v1/openapi.json`

const openApi = z.object({
  servers: z.tuple([z.object({ url: z.string() })]),
  paths: z.record(
    z.string(),
    z.record(z.string(), z.object({ responses: z.record(z.string(), z.unknown()) })),
  ),
  components: z.object({
    securitySchemes: z.object({
      oauth2: z.object({
        flows: z.object({
          authorizationCode: z.object({
            authorizationUrl: z.string(),
            tokenUrl: z.string(),
            refreshUrl: z.string(),
            scopes: z.record(z.string(), z.string()),
          }),
        }),
      }),
    }),
  }),
})

const fetchDocument = async () => openApi.parse(await (await GET(new Request(url))).json())

test("anyone can read the document, while other methods and paths still need sign-in", async () => {
  const response = await GET(new Request(url))
  expect(response.status).toBe(200)
  expect(response.headers.get("Content-Type")).toBe("application/json")
  expect(response.headers.get("Cache-Control")).toBe("no-cache")
  expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*")
  const etag = response.headers.get("ETag")
  expect(etag).toBe(
    `"${createHash("sha256")
      .update(await response.text())
      .digest("hex")}"`,
  )
  assert(etag)
  expect((await GET(new Request(url, { method: "HEAD" }))).status).toBe(200)
  const unchanged = await GET(new Request(url, { headers: { "If-None-Match": etag } }))
  expect(unchanged.status).toBe(304)
  expect(unchanged.headers.get("ETag")).toBe(etag)
  expect(unchanged.headers.get("Cache-Control")).toBe("no-cache")
  const stale = await GET(new Request(url, { headers: { "If-None-Match": '"stale"' } }))
  expect(stale.status).toBe(200)

  for (const response of [
    await POST(new Request(url, { method: "POST" })),
    await GET(new Request(`${url}/`)),
  ]) {
    expect(response.status, response.url).toBe(401)
  }
})

// A failure here means the published contract changed: check it against "HTTP API" in the
// README before updating the snapshot. CI blocks changes that break v1.
test("the document matches the committed one", async () => {
  const response = await GET(new Request(url))
  await expect(await response.text()).toMatchFileSnapshot("../openapi.json")
})

test("the document describes every served operation, and only those", async () => {
  const { servers, paths } = await fetchDocument()
  const documented = Object.entries(paths).flatMap(([path, item]) =>
    Object.keys(item).map(
      (method) =>
        `${method.toUpperCase()} ${servers[0].url}${path.replaceAll(/{([^}]+)}/g, ":$1")}`,
    ),
  )
  const served = api.routes
    .filter(({ method }) => method !== "ALL")
    .map(({ method, path }) => `${method} ${path}`)
    .filter((operation) => operation !== "GET /api/v1/openapi.json")
  expect([...new Set(served)].sort()).toEqual(documented.sort())
})

// The session gate answers every operation with 401 without a caller and every write with 403
// when it carries cookies from another origin or 413 when its body is too large, and onError can answer any of them with 500.
test("each operation documents the gate's errors and 500, and never a redirect", async () => {
  const { paths } = await fetchDocument()
  for (const [path, item] of Object.entries(paths)) {
    for (const [method, { responses }] of Object.entries(item)) {
      const statuses = Object.keys(responses)
      expect(statuses, `${method} ${path}`).toEqual(expect.arrayContaining(["401", "500"]))
      if (!["get", "head", "options"].includes(method)) {
        expect(statuses, `${method} ${path}`).toEqual(expect.arrayContaining(["403", "413"]))
      }
      expect(statuses.filter((status) => !/^[245]\d\d$/.test(status))).toEqual([])
    }
  }
})

test("the document points to the app's sign-in flow", async () => {
  const flow = (await fetchDocument()).components.securitySchemes.oauth2.flows.authorizationCode
  expect(flow).toEqual({
    authorizationUrl: "/api/auth/oauth2/authorize",
    tokenUrl: "/api/auth/oauth2/token",
    refreshUrl: "/api/auth/oauth2/token",
    scopes: { api: expect.any(String), offline_access: expect.any(String) },
  })
  expect(servedPaths).toEqual(expect.arrayContaining(["/oauth2/authorize", "/oauth2/token"]))
})

test("the docs page loads Redoc and the document from this app", async () => {
  const page = await getDocs().text()
  expect(page).toContain(`spec-url="${new URL(url).pathname}"`)
  expect(page).toContain('src="/docs/redoc.js"')
  // The page's CSS hides Redoc's credit by this link.
  const credit = "https://redocly.com/redoc/"
  expect(page).toContain(credit)
  expect(await (await getBundle()).text()).toContain(credit)
})

test("the API catalog links to this app's API, its document and its docs", async () => {
  const catalog = getCatalog()
  expect(catalog.headers.get("Content-Type")).toBe(
    'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
  )
  expect(catalog.headers.get("Link")).toBe(
    `<${env.appOrigin}/.well-known/api-catalog>; rel="api-catalog"`,
  )
  expect(catalog.headers.get("Access-Control-Allow-Origin")).toBe("*")

  const { servers } = await fetchDocument()
  const type = ({ headers }: Response) => headers.get("Content-Type")?.split(";")[0]
  expect(await catalog.json()).toEqual({
    linkset: [
      {
        anchor: env.appOrigin + servers[0].url,
        "service-desc": [{ href: url, type: type(await GET(new Request(url))) }],
        "service-doc": [{ href: `${env.appOrigin}/docs`, type: type(getDocs()) }],
      },
    ],
  })
})

test("llms.txt points only to the API's public pages and the served MCP address", async () => {
  const text = await getLlmsTxt().text()
  const { resource } = await getMcpResource().json()
  const docs = `${env.appOrigin}/docs`
  const urls = new Set(Array.from(text.matchAll(/https?:[^\s),]+/g), ([found]) => found))
  expect(urls).toEqual(new Set([url, docs, resource]))

  expect(text).toContain(
    `claude mcp add --transport http example ${resource} && claude mcp login example\n`,
  )
  expect(text).toContain(`codex mcp add example --url ${resource} && codex mcp login example\n`)
})
