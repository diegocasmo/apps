import { expect, test, vi } from "vitest"
import { createMcp } from "./index"

const handled = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(async () => new Response()),
)
vi.mock("@modelcontextprotocol/server", () => ({
  createMcpHandler: () => ({ fetch: handled }),
  McpServer: vi.fn(),
}))

const authenticate = vi.fn(async () => ({ userId: "owner" }))
const mcp = createMcp({
  title: "Test",
  appOrigin: "https://app.example",
  authenticate,
  api: { fetch: vi.fn() },
})

test("a body that is too large gets 413 before the caller is checked", async () => {
  const body = new Uint8Array(200 * 1024)
  const response = await mcp(new Request("https://app.example/mcp", { method: "POST", body }))
  expect(response.status).toBe(413)
  expect(authenticate).not.toHaveBeenCalled()
})

test("tools get a copy of the request without the client's token", async () => {
  const request = new Request("https://app.example/mcp", {
    headers: { authorization: "Bearer secret" },
  })
  await mcp(request)
  const seen = handled.mock.calls[0]?.[0]
  expect(seen).not.toBe(request)
  expect(seen?.headers.has("authorization")).toBe(false)
})
