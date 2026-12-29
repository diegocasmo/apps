import { fetchClientMetadataResource } from "@better-auth/cimd/node"
import { prerender } from "react-dom/static"
import { beforeEach, expect, onTestFinished, test, vi } from "vitest"
import { z } from "zod"
import { GET as authorizationServer } from "./app/.well-known/oauth-authorization-server/api/auth/route"
import { GET as protectedResource } from "./app/.well-known/oauth-protected-resource/mcp/route"
import { GET as apiGet } from "./app/api/v1/[...path]/route"
import Consent from "./app/consent/page"
import { POST } from "./app/mcp/route"
import Home from "./app/page"
import { api } from "./api"
import { getDb } from "./db"
import { env } from "./env"
import {
  approve,
  askToAuthorize,
  authorize,
  heldBody,
  redirectUri,
  signedIn,
  signedInPost,
  token,
} from "./oauth-test-client"
import { oauthResource } from "./schema"

const request = vi.hoisted(() => ({ cookie: "" }))
vi.mock("next/headers", () => ({ headers: async () => new Headers(request) }))
vi.mock("@better-auth/cimd/node", () => ({ fetchClientMetadataResource: vi.fn() }))

const resource = `${env.appOrigin}/mcp`
const clientId = "https://client.example/metadata.json"
const document = {
  client_id: clientId,
  client_name: "Test client",
  redirect_uris: [redirectUri],
  token_endpoint_auth_method: "none",
}

beforeEach(async () => {
  vi.mocked(fetchClientMetadataResource).mockImplementation(async () => Response.json(document))
  // Better Auth adds this once per process, and the shared setup empties every table per test.
  await getDb()
    .insert(oauthResource)
    .values({ identifier: resource, name: "MCP", createdAt: new Date() })
    .onConflictDoNothing()
})

const connect = (cookie: string) => approve(cookie, [resource], clientId, "mcp")

const mcpRequest = (headers: Record<string, string>, method: string, params?: object) =>
  new Request(resource, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-11-25",
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  })
const listTools = (headers: Record<string, string> = {}) => POST(mcpRequest(headers, "tools/list"))
const callTool = async (accessToken: string, name: string, args: object = {}) => {
  const params = { name, arguments: args }
  const response = await POST(mcpRequest(bearer(accessToken), "tools/call", params))
  const [, message = ""] = /^data: (.+)$/m.exec(await response.text()) ?? []
  return JSON.parse(message).result
}
const bearer = (accessToken: string) => ({ authorization: `Bearer ${accessToken}` })
const refresh = (refresh_token: string, extra: Record<string, string> = {}) =>
  token({ client_id: clientId, grant_type: "refresh_token", refresh_token, ...extra })

test("a client finds where to authorize from the 401 alone", async () => {
  const anonymous = await listTools()
  expect(anonymous.status).toBe(401)
  const challenge = anonymous.headers.get("WWW-Authenticate")
  expect(challenge).toBe(
    `Bearer resource_metadata="${env.appOrigin}/.well-known/oauth-protected-resource/mcp", scope="mcp"`,
  )

  const metadata = await protectedResource().json()
  expect(metadata).toMatchObject({ resource, scopes_supported: ["mcp"] })
  const server = await (
    await authorizationServer(
      new Request(`${env.appOrigin}/.well-known/oauth-authorization-server/api/auth`),
    )
  ).json()
  expect(metadata.authorization_servers).toEqual([server.issuer])
  expect(server.client_id_metadata_document_supported).toBe(true)
  expect(server).not.toHaveProperty("registration_endpoint")
})

test("an approved client that asked only for mcp connects, and renews after the owner signs out", async () => {
  const { cookie } = await signedIn()
  const tokens = await connect(cookie)
  const listed = await listTools(bearer(tokens.access_token))
  expect(listed.status).toBe(200)
  expect(await listed.text()).toContain('"name":"list_organizations"')

  await signedInPost(cookie, "/sign-out", {})
  expect((await listTools(bearer(tokens.access_token))).status).toBe(401)
  const renewed = await (await refresh(tokens.refresh_token)).json()
  expect((await listTools(bearer(renewed.access_token))).status).toBe(200)
})

test("disconnecting ends access and renewal", async () => {
  const { cookie } = await signedIn()
  const tokens = await connect(cookie)
  await signedInPost(cookie, "/connections/disconnect", { clientId })
  const refused = await listTools(bearer(tokens.access_token))
  expect(refused.status).toBe(401)
  expect(refused.headers.get("WWW-Authenticate")).toContain('error="invalid_token"')
  expect((await refresh(tokens.refresh_token)).status).toBe(400)
})

test("a disconnected client can't finish a call it had already started", async () => {
  const { cookie } = await signedIn()
  const { access_token } = await connect(cookie)
  const call = async (meanwhile: () => Promise<unknown>) => {
    const whole = mcpRequest(bearer(access_token), "tools/call", { name: "list_organizations" })
    const body = heldBody(await whole.text(), meanwhile)
    const init = { method: "POST", headers: whole.headers, body, duplex: "half" }
    return POST(new Request(resource, init))
  }
  expect(await (await call(async () => {})).text()).toContain("My organization")
  const disconnect = () => signedInPost(cookie, "/connections/disconnect", { clientId })
  expect((await call(disconnect)).status).toBe(401)
})

test("the API's token and the browser session get 401 at /mcp", async () => {
  const { cookie } = await signedIn()
  const direct = await approve(cookie)
  for (const headers of [bearer(direct.access_token), { cookie }])
    expect((await listTools(headers)).status).toBe(401)
})

test("an MCP client's token gets 401 at the API, and it can't ask for more", async () => {
  const { cookie } = await signedIn()
  const { access_token } = await connect(cookie)
  const organizations = `${env.appOrigin}/api/v1/organizations`
  const called = await apiGet(new Request(organizations, { headers: bearer(access_token) }))
  expect(called.status).toBe(401)

  const wider = await authorize(cookie, [resource], clientId, "mcp api")
  expect(wider.location.searchParams.get("error")).toBe("invalid_scope")
  const elsewhere = await authorize(cookie, [`${env.appOrigin}/api/v1`], clientId, "mcp")
  expect(elsewhere.location.searchParams.get("error")).toBe("invalid_target")
})

test("a token renewed without the mcp scope gets 403 and learns which scope it needs", async () => {
  const { refresh_token } = await connect((await signedIn()).cookie)
  const narrowed = await (await refresh(refresh_token, { scope: "offline_access" })).json()
  const refused = await listTools(bearer(narrowed.access_token))
  expect(refused.status).toBe(403)
  expect(refused.headers.get("WWW-Authenticate")).toMatch(/error="insufficient_scope".*scope="mcp"/)
})

test("a page on another port gets 403", async () => {
  const { access_token } = await connect((await signedIn()).cookie)
  const origin = "http://localhost:4000"
  expect((await listTools({ ...bearer(access_token), origin })).status).toBe(403)
  expect((await listTools({ ...bearer(access_token), origin: env.appOrigin })).status).toBe(200)
})

test("a connected client can't open a stream that would outlive a disconnect", async () => {
  const headers = bearer((await connect((await signedIn()).cookie)).access_token)
  const version = "2026-07-28"
  const listen = await POST(
    new Request(resource, {
      method: "POST",
      headers: {
        ...headers,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": version,
        "mcp-method": "subscriptions/listen",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "subscriptions/listen",
        params: {
          notifications: { toolsListChanged: true },
          _meta: {
            "io.modelcontextprotocol/protocolVersion": version,
            "io.modelcontextprotocol/clientInfo": { name: "test", version: "1" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      }),
    }),
  )
  expect(await listen.json()).toMatchObject({ error: { message: "Subscription limit reached" } })
})

test("the tool reads what the web app reads, with the same API request", async () => {
  const [owner] = [await signedIn(), await signedIn()]
  const url = `${env.appOrigin}/api/v1/organizations`
  const web = await (await apiGet(new Request(url, { headers: { cookie: owner.cookie } }))).json()
  expect(web.items).toHaveLength(1)
  const { access_token } = await connect(owner.cookie)

  const sent = vi.spyOn(api, "fetch")
  onTestFinished(() => sent.mockRestore())
  expect((await callTool(access_token, "list_organizations")).structuredContent).toEqual(web)
  const [request, caller] = sent.mock.calls[0] ?? []
  expect([request?.method, request?.url, caller]).toEqual(["GET", url, { userId: owner.userId }])
})

test("the API's refusal reaches the client as a failed call", async () => {
  const { access_token } = await connect((await signedIn()).cookie)
  const denied = vi
    .spyOn(api, "fetch")
    .mockImplementation(async () =>
      Response.json(
        { title: "Forbidden", status: 403, detail: "Refused by the API." },
        { status: 403 },
      ),
    )
  onTestFinished(() => denied.mockRestore())
  expect(await callTool(access_token, "list_organizations")).toEqual({
    isError: true,
    content: [{ type: "text", text: "Refused by the API." }],
  })
})

const organizationOf = async (cookie: string) => {
  const url = `${env.appOrigin}/api/v1/organizations`
  const { items } = await (await apiGet(new Request(url, { headers: { cookie } }))).json()
  return items[0]
}

test("a rename through the tool is the API's own update, and the web app reads it", async () => {
  const owner = await signedIn()
  const { id } = await organizationOf(owner.cookie)
  const { access_token } = await connect(owner.cookie)

  const sent = vi.spyOn(api, "fetch")
  onTestFinished(() => sent.mockRestore())
  const renamed = await callTool(access_token, "update_organization", { id, name: " Acme " })
  expect(renamed.structuredContent).toEqual({ id, name: "Acme" })
  const [request, caller] = sent.mock.calls[0] ?? []
  const url = `${env.appOrigin}/api/v1/organizations/${id}`
  expect([request?.method, request?.url, caller]).toEqual(["PUT", url, { userId: owner.userId }])
  expect(await organizationOf(owner.cookie)).toEqual({ id, name: "Acme" })
})

test("a name or ID that breaks the API's rules fails with the reason and changes nothing", async () => {
  const { cookie } = await signedIn()
  const before = await organizationOf(cookie)
  const { access_token } = await connect(cookie)
  for (const [input, reason] of [
    [{ id: before.id, name: "a".repeat(101) }, "name: Enter 1 to 100 characters."],
    [{ id: "..", name: "Acme" }, "id: Invalid UUID"],
  ] as const) {
    const refused = await callTool(access_token, "update_organization", input)
    expect(refused.isError).toBe(true)
    expect(refused.content[0].text).toContain(reason)
  }
  expect(await organizationOf(cookie)).toEqual(before)
})

test("another owner's organization can't be renamed", async () => {
  const [caller, other] = [await signedIn(), await signedIn()]
  const theirs = await organizationOf(other.cookie)
  const { access_token } = await connect(caller.cookie)
  const input = { id: theirs.id, name: "Taken" }
  const refused = await callTool(access_token, "update_organization", input)
  expect(refused.isError).toBe(true)
  expect(refused.content[0].text).toContain("No organization was found with this ID.")
  expect(await organizationOf(other.cookie)).toEqual(theirs)
})

test("each problem the API lists reaches the client", async () => {
  const { access_token } = await connect((await signedIn()).cookie)
  const errors = [
    { pointer: "#/name", detail: "Too long." },
    { pointer: "#/plan", detail: "Unknown." },
  ]
  const invalid = vi
    .spyOn(api, "fetch")
    .mockImplementation(async () =>
      Response.json(
        { title: "Unprocessable Content", status: 422, detail: "Fix each problem.", errors },
        { status: 422 },
      ),
    )
  onTestFinished(() => invalid.mockRestore())
  const input = { id: crypto.randomUUID(), name: "Acme" }
  expect(await callTool(access_token, "update_organization", input)).toEqual({
    isError: true,
    content: [{ type: "text", text: "Fix each problem.\n#/name: Too long.\n#/plan: Unknown." }],
  })
})

test("a client whose metadata has no name is never offered for approval", async () => {
  const { client_name: _, ...unnamed } = document
  const url = "https://unnamed.example/metadata.json"
  vi.mocked(fetchClientMetadataResource).mockImplementation(async () =>
    Response.json({ ...unnamed, client_id: url }),
  )
  const { response } = await askToAuthorize((await signedIn()).cookie, [resource], url, "mcp")
  expect(await response.text()).toContain("client_name")
})

test("server code calls the API as the owner it verified, and an HTTP request can't", async () => {
  const [owner, other] = [await signedIn(), await signedIn()]
  const url = `${env.appOrigin}/api/v1/organizations`
  const list = z.object({ items: z.array(z.object({ id: z.string() })).length(1) })
  const own = async (userId: string) =>
    list.parse(await (await api.fetch(new Request(url), { userId })).json()).items[0]?.id
  const [mine, theirs] = [await own(owner.userId), await own(other.userId)]
  expect(mine).not.toBe(theirs)

  // Next passes a second argument to every route.
  const context = { params: Promise.resolve({ path: ["organizations"] }), userId: owner.userId }
  expect((await Reflect.apply(apiGet, undefined, [new Request(url), context])).status).toBe(401)
})

test("the homepage preview names only tools this app serves", async () => {
  const { access_token } = await connect((await signedIn()).cookie)
  const tools = await (await listTools(bearer(access_token))).text()
  const html = await new Response((await prerender(Home())).prelude).text()
  const named = Array.from(html.matchAll(/<code[^>]*>(\w+)</g), ([, name]) => name)
  expect(named).not.toEqual([])
  for (const name of named) expect(tools).toContain(`"name":"${name}"`)
})

test("the approval page names the client's host and where its approval goes", async () => {
  request.cookie = (await signedIn()).cookie
  const { location } = await authorize(request.cookie, [resource], clientId, "mcp")
  const query = location.searchParams
  const searchParams = Object.fromEntries([...query.keys()].map((key) => [key, query.getAll(key)]))
  const page = await Consent({ searchParams: Promise.resolve(searchParams) })
  const html = await new Response((await prerender(page)).prelude).text()
  expect(html).toContain("<code>client.example</code>")
  expect(html).toContain("MCP")
  expect(html).toContain("<code>127.0.0.1:54321</code>")
})

test("a client can't have its approval sent to an installed app's own scheme", async () => {
  const id = "https://native.example/metadata.json"
  const redirect = "native.app://client.example/callback"
  vi.mocked(fetchClientMetadataResource).mockImplementation(async () =>
    Response.json({
      ...document,
      client_id: id,
      redirect_uris: [redirect],
      application_type: "native",
    }),
  )
  const { cookie } = await signedIn()
  const { response } = await askToAuthorize(cookie, [resource], id, "mcp", redirect)
  expect(`${response.headers.get("location")}${await response.text()}`).toContain(
    "invalid_redirect",
  )
})

test("a valid token keeps working while the client's metadata host is down", async () => {
  const id = "https://outage.example/metadata.json"
  vi.mocked(fetchClientMetadataResource).mockImplementation(async () =>
    Response.json({ ...document, client_id: id }, { headers: { "cache-control": "max-age=300" } }),
  )
  const { access_token } = await approve((await signedIn()).cookie, [resource], id, "mcp")
  const down = vi.fn(async () => new Response(null, { status: 503 }))
  vi.mocked(fetchClientMetadataResource).mockImplementation(down)
  onTestFinished(() => void vi.useRealTimers())
  vi.useFakeTimers({ now: Date.now() + 301_000, toFake: ["Date"] })
  expect((await listTools(bearer(access_token))).status).toBe(200)
  expect(down).toHaveBeenCalled()
})
