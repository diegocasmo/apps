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

export const apiResource = (baseURL: string) => `${baseURL}/api/v1`

const directClientDiscovery = (baseURL: string): OAuthProviderExtension => ({
  clientDiscovery: {
    id: "direct-client",
    matches: (clientId) => clientId === directClient.clientId,
    resolve: async (ctx, clientId, existing) => {
      if (existing) return existing
      const { adapter } = ctx.context
      const now = new Date()
      const identifier = apiResource(baseURL)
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
    scopes: ["api", "offline_access"],
    grantTypes: ["authorization_code", "refresh_token"],
    refreshTokenReuseInterval: 30,
    extensions: [directClientDiscovery(baseURL)],
  } satisfies OAuthOptions<string[]>
}

export const apiTokens = (resource: string, db: Db) =>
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
            if (params.client_id !== directClient.clientId || params.resource !== undefined) return
            return { context: { [key]: { ...params, resource } } }
          }),
        },
      ],
    },
    endpoints: {
      verifyApiToken: createAuthEndpoint(
        "/api-tokens/verify",
        { method: "POST", body: z.object({ token: z.string() }), metadata: { SERVER_ONLY: true } },
        async (ctx) => {
          let token
          try {
            token = await activeToken(ctx, ctx.body.token)
          } catch (error) {
            if (isAPIError(error) && [400, 401].includes(error.statusCode)) return { userId: null }
            throw error
          }
          const scopes = typeof token.scope === "string" ? token.scope.split(" ") : []
          const valid =
            token.iss === ctx.context.baseURL &&
            token.aud === resource &&
            scopes.includes("api") &&
            token.cnf === undefined
          const { sub, client_id } = token
          const approved =
            valid &&
            typeof sub === "string" &&
            typeof client_id === "string" &&
            (await isApproved(db, sub, client_id))
          return { userId: approved ? sub : null }
        },
      ),
    },
  }) satisfies BetterAuthPlugin
