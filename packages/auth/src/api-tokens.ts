import {
  getOAuthProviderApi,
  type OAuthOptions,
  type OAuthProviderExtension,
  type SchemaClient,
} from "@better-auth/oauth-provider"
import type { BetterAuthPlugin } from "better-auth"
import { createAuthEndpoint, createAuthMiddleware, isAPIError } from "better-auth/api"
import { z } from "zod"

// The client a script or terminal uses: public, so it proves itself with PKCE, and it may
// listen on any loopback port (RFC 8252 §7.3).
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

// Created on first use, so every app and environment gets it with nothing to run.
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
        // A concurrent first request created it.
        if ((error as { cause?: { code?: string } }).cause?.code !== "23505") throw error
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
    loginPage: "/",
    consentPage: "/consent",
    // Opaque tokens can be revoked; Better Auth's JWT access tokens can't.
    disableJwtPlugin: true,
    scopes: ["api", "offline_access"],
    grantTypes: ["authorization_code", "refresh_token"],
    // Lets a client retry a refresh whose response it lost, without losing its grant.
    refreshTokenReuseInterval: 30,
    extensions: [directClientDiscovery(baseURL)],
  } satisfies OAuthOptions<string[]>
}

// Server only: the gate calls it in process, so tokens need no introspection client.
export const apiTokens = (resource: string) =>
  ({
    id: "api-tokens",
    hooks: {
      before: [
        {
          // Without a resource the provider issues a token with no audience, which the API
          // rejects; RFC 8707 §2.1 lets the server pick a default instead.
          matcher: (ctx) => ctx.path === "/oauth2/authorize",
          handler: createAuthMiddleware(async (ctx) => {
            const key = ctx.method === "GET" ? "query" : "body"
            const params = ctx[key] as Record<string, unknown> | undefined
            if (params?.client_id !== directClient.clientId || params.resource !== undefined) return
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
            // The provider's own options, with the defaults it filled in when it started.
            const { options } = ctx.context.getPlugin("oauth-provider")!
            token = await getOAuthProviderApi(ctx, options).requireActiveAccessToken(ctx.body.token)
          } catch (error) {
            // Unknown, expired and revoked tokens; anything else is our failure.
            if (isAPIError(error) && [400, 401].includes(error.statusCode)) return { userId: null }
            throw error
          }
          const scopes = typeof token.scope === "string" ? token.scope.split(" ") : []
          // The provider only says the token is active. A token for this app's MCP endpoint,
          // or for several resources at once, must not open the API.
          const valid =
            token.iss === ctx.context.baseURL &&
            token.aud === resource &&
            typeof token.sub === "string" &&
            scopes.includes("api") &&
            token.cnf === undefined
          return { userId: valid ? token.sub! : null }
        },
      ),
    },
  }) satisfies BetterAuthPlugin
