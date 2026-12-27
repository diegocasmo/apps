import type { authenticateMcp } from "@apps/auth"
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server"

type Authenticate = (headers: Headers) => ReturnType<typeof authenticateMcp>

export type McpSettings = { title: string; appOrigin: string; authenticate: Authenticate }

const metadataPath = "/.well-known/oauth-protected-resource/mcp"

export function createMcp({ title, appOrigin, authenticate }: McpSettings) {
  const { fetch } = createMcpHandler(
    () =>
      new McpServer(
        { name: title, version: "1" },
        { capabilities: { tools: { listChanged: false } } },
      ),
    // A subscription is checked only when it opens, so it would outlive a disconnect.
    { maxSubscriptions: 0 },
  )
  return async (request: Request) => {
    // Only browsers send Origin. The SDK's own check ignores the scheme and port.
    const origin = request.headers.get("origin")
    if (origin !== null && origin !== appOrigin) return refuse(403, "Origin not allowed.")

    const caller = await authenticate(request.headers)
    if (caller.userId !== null) return fetch(request)
    const { error } = caller
    const challenge = [
      ...(error ? [`error="${error}"`] : []),
      `resource_metadata="${appOrigin}${metadataPath}"`,
      'scope="mcp"',
    ].join(", ")
    return refuse(
      error === "insufficient_scope" ? 403 : 401,
      "Authorize this client, then send its token in the Authorization header.",
      { "WWW-Authenticate": `Bearer ${challenge}` },
    )
  }
}

function refuse(status: number, message: string, headers: Record<string, string> = {}) {
  return Response.json(
    { jsonrpc: "2.0", error: { code: -32000, message }, id: null },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  )
}

export const mcpResourceMetadata = (appOrigin: string) =>
  Response.json({
    resource: `${appOrigin}/mcp`,
    authorization_servers: [`${appOrigin}/api/auth`],
    scopes_supported: ["mcp"],
    bearer_methods_supported: ["header"],
  })
