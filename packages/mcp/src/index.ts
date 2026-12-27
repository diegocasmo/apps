import { type ApiError, createClient, organizationList } from "@apps/api/client"
import type { createApi } from "@apps/api/server"
import type { authenticateMcp } from "@apps/auth"
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server"
import { z } from "zod"

type Authenticate = (headers: Headers) => ReturnType<typeof authenticateMcp>

export type McpSettings = {
  title: string
  appOrigin: string
  authenticate: Authenticate
  api: Pick<ReturnType<typeof createApi>, "fetch">
}

const metadataPath = "/.well-known/oauth-protected-resource/mcp"

export function createMcp({ title, appOrigin, authenticate, api }: McpSettings) {
  const serverFor = (userId: string) => {
    const client = createClient((path, init) =>
      api.fetch(new Request(new URL(path, appOrigin), init), { userId }),
    )
    const server = new McpServer(
      { name: title, version: "1" },
      { capabilities: { tools: { listChanged: false } } },
    )
    server.registerTool(
      "list_organizations",
      {
        title: "List organizations",
        // Claude Code and Codex don't show the model the output schema.
        description: "List the organizations you own, each with its ID and name.",
        inputSchema: z.strictObject({}),
        outputSchema: organizationList,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      async () => {
        const { data, error } = await client.listOrganizations()
        return error ? toolError(error) : { structuredContent: data }
      },
    )
    return server
  }
  return async (request: Request) => {
    // Only browsers send Origin. The SDK's own check ignores the scheme and port.
    const origin = request.headers.get("origin")
    if (origin !== null && origin !== appOrigin) return refuse(403, "Origin not allowed.")

    const caller = await authenticate(request.headers)
    const { userId } = caller
    if (userId !== null) {
      return createMcpHandler(() => serverFor(userId), { maxSubscriptions: 0 }).fetch(
        withoutToken(request),
      )
    }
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

// Tools can read the request, and must never see the client's token. Next's request keeps its own
// copy of the headers, and passing it whole to new Request throws.
function withoutToken({ url, method, headers: sent, body, signal }: Request) {
  const headers = new Headers(sent)
  headers.delete("authorization")
  const init = { method, headers, body, signal, duplex: "half" }
  return new Request(url, init)
}

const toolError = ({ detail }: ApiError) => ({
  isError: true as const,
  content: [{ type: "text" as const, text: detail }],
})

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
