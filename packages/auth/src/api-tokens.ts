import {
  type OAuthOptions,
  type OAuthProviderExtension,
  type SchemaClient,
} from "@better-auth/oauth-provider"
import type { BetterAuthPlugin } from "better-auth"
import { createAuthEndpoint, createAuthMiddleware, isAPIError } from "better-auth/api"
import { z } from "zod"
import { activeToken, isApproved } from "./connections"
import { type Db, isUniqueViolation } from "./postgres"

export const directClient = {
  clientId: "direct",
  name: "Direct client",
  redirectUris: ["http://127.0.0.1/callback"],
  tokenEndpointAuthMethod: "none",
  grantTypes: ["authorization_code", "refresh_token"],
  responseTypes: ["code"],
  applicationType: "native",
  scopes: ["api", "offline_access"],
  requirePKCE: true,
} satisfies SchemaClient<string[]>

export const tokenResources = (baseURL: string) => ({
  api: `${baseURL}/api/v1`,
  mcp: `${baseURL}/mcp`,
})
type Resources = ReturnType<typeof tokenResources>

const directClientDiscovery = (baseURL: string): OAuthProviderExtension => ({
  clientDiscovery: {
    id: "direct-client",
    matches: (clientId) => clientId === directClient.clientId,
    resolve: async (ctx, clientId, existing) => {
      if (existing) return existing
      const { adapter } = ctx.context
      const now = new Date()
      const identifier = tokenResources(baseURL).api
      try {
        // All or nothing: a client row without its link would never be repaired, since the
        // provider asks this discovery only about clients it can't find.
        return await adapter.transaction(async (trx) => {
          const resource = await trx.findOne({
            model: "oauthResource",
            where: [{ field: "identifier", value: identifier }],
          })
          if (!resource)
            await trx.create({
              model: "oauthResource",
              data: { identifier, name: "API", disabled: false, policyVersion: 1, createdAt: now },
            })
          const client = await trx.create<SchemaClient<string[]>>({
            model: "oauthClient",
            data: { ...directClient, createdAt: now, updatedAt: now },
          })
          await trx.create({
            model: "oauthClientResource",
            data: { clientId, resourceId: identifier, createdAt: now },
          })
          return client
        })
      } catch (error) {
        if (!isUniqueViolation(error)) throw error
        const created = await adapter.findOne<SchemaClient<string[]>>({
          model: "oauthClient",
          where: [{ field: "clientId", value: clientId }],
        })
        if (!created) throw error
        return created
      }
    },
  },
})

export function oauthProviderOptions(baseURL: string) {
  return {
    loginPage: "/app",
    consentPage: "/consent",
    disableJwtPlugin: true,
    scopes: ["api", "mcp", "offline_access"],
    grantTypes: ["authorization_code", "refresh_token"],
    refreshTokenReuseInterval: 30,
    resources: [tokenResources(baseURL).mcp],
    // The provider calls it registration when it first stores an MCP client's metadata document.
    clientRegistrationDefaultResources: [tokenResources(baseURL).mcp],
    clientRegistrationDefaultScopes: ["mcp", "offline_access"],
    // MCP allows only HTTPS and localhost. Any installed app can claim a scheme like `app:`, so the
    // owner couldn't tell who gets the approval.
    validateRedirectUri: (uri, _registered, matched) =>
      matched && ["http:", "https:"].includes(new URL(uri).protocol),
    extensions: [directClientDiscovery(baseURL)],
  } satisfies OAuthOptions<string[]>
}

export type Verified =
  | { userId: string }
  | { userId: null; error: "invalid_token" | "insufficient_scope" }
const invalidToken = { userId: null, error: "invalid_token" } as const

export const apiTokens = (resources: Resources, db: Db) =>
  ({
    id: "api-tokens",
    hooks: {
      before: [
        {
          matcher: (ctx) => ctx.path === "/oauth2/authorize",
          handler: createAuthMiddleware(async (ctx) => {
            const key = ctx.method === "GET" ? "query" : "body"
            const parsed = z.record(z.string(), z.unknown()).safeParse(ctx[key])
            if (!parsed.success) return
            const params = parsed.data
            if (params.client_id === directClient.clientId) {
              if (params.resource !== undefined) return
              return { context: { [key]: { ...params, resource: resources.api } } }
            }
            // Without it a client gets no refresh token and stops when the owner signs out. A
            // request with no scope gets the client's registered ones, which include it.
            const scope = typeof params.scope === "string" ? params.scope : ""
            const scopes = scope.split(" ")
            if (!scopes.includes("mcp") || scopes.includes("offline_access")) return
            return { context: { [key]: { ...params, scope: `${scope} offline_access` } } }
          }),
        },
      ],
    },
    endpoints: {
      verifyToken: createAuthEndpoint(
        "/api-tokens/verify",
        {
          method: "POST",
          body: z.object({ token: z.string(), scope: z.enum(["api", "mcp"]) }),
          metadata: { SERVER_ONLY: true },
        },
        async (ctx): Promise<Verified> => {
          const { scope } = ctx.body
          let token
          try {
            token = await activeToken(ctx, ctx.body.token)
          } catch (error) {
            if (isAPIError(error) && [400, 401].includes(error.statusCode)) return invalidToken
            throw error
          }
          const valid =
            token.iss === ctx.context.baseURL &&
            token.aud === resources[scope] &&
            token.cnf === undefined
          const { sub, client_id } = token
          const approved =
            valid &&
            typeof sub === "string" &&
            typeof client_id === "string" &&
            (await isApproved(db, sub, client_id))
          if (!approved) return invalidToken
          const scopes = typeof token.scope === "string" ? token.scope.split(" ") : []
          return scopes.includes(scope)
            ? { userId: sub }
            : { userId: null, error: "insufficient_scope" }
        },
      ),
    },
  }) satisfies BetterAuthPlugin
