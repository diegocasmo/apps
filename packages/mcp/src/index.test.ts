import { expect, test, vi } from "vitest"
import { createMcp } from "./index"

const handled = vi.hoisted(() =>
  vi.fn<(request: Request) => Promise<Response>>(async () => new Response()),
)
vi.mock("@modelcontextprotocol/server", () => ({
  createMcpHandler: () => ({ fetch: handled }),
  McpServer: vi.fn(),
}))

test("tools get a copy of the request without the client's token", async () => {
  const mcp = createMcp({
    title: "Test",
    appOrigin: "https://app.example",
    authenticate: async () => ({ userId: "owner" }),
    api: { fetch: vi.fn() },
  })
  const request = new Request("https://app.example/mcp", {
    method: "POST",
    headers: { authorization: "Bearer secret", "mcp-method": "tools/list" },
    body: "{}",
  })
  await mcp(request)
  const seen = handled.mock.calls[0]?.[0]
  expect(seen).not.toBe(request)
  expect([...(seen?.headers.keys() ?? [])]).not.toContain("authorization")
  expect(seen?.headers.get("mcp-method")).toBe("tools/list")
  expect(await seen?.text()).toBe("{}")
})
