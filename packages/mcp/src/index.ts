import {
  type ApiError,
  createClient,
  organization,
  organizationList,
  organizationUpdate,
} from "@apps/api/client"
import { bufferBody, type createApi } from "@apps/api/server"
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
    server.registerTool(
      "update_organization",
      {
        title: "Update organization",
        description:
          "Rename an organization. You must own it. Get its ID from list_organizations. " +
          "Returns the updated organization.",
        inputSchema: organizationUpdate.extend({ id: organization.shape.id }),
        outputSchema: organization,
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async ({ id, ...update }) => {
        const { data, error } = await client.updateOrganization(id, update)
        return error ? toolError(error) : { structuredContent: data }
      },
    )
    return server
  }
  return async (request: Request) => {
    // Only browsers send Origin. The SDK's own check ignores the scheme and port.
    const origin = request.headers.get("origin")
    if (origin !== null && origin !== appOrigin) return refuse(403, "Origin not allowed.")

    const buffered = await bufferBody(request)
    if (!(buffered instanceof Request)) return refuse(buffered.status, buffered.detail)
    const caller = await authenticate(request.headers)
    const { userId } = caller
    if (userId !== null) {
      buffered.headers.delete("authorization")
      return createMcpHandler(() => serverFor(userId), { maxSubscriptions: 0 }).fetch(buffered)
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

const toolError = ({ detail, errors = [] }: ApiError) => ({
  isError: true as const,
  content: [
    {
      type: "text" as const,
      text: [detail, ...errors.map((error) => `${error.pointer}: ${error.detail}`)].join("\n"),
    },
  ],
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
