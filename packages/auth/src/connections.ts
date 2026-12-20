import { getOAuthProviderApi } from "@better-auth/oauth-provider"
import type { BetterAuthPlugin } from "better-auth"
import {
  APIError,
  createAuthEndpoint,
  createAuthMiddleware,
  getSessionFromCtx,
  sessionMiddleware,
} from "better-auth/api"
import { and, eq, sql } from "drizzle-orm"
import { ok } from "node:assert"
import { z } from "zod"
import type { Db } from "./postgres"
import {
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  verification,
} from "./schema"

type Context = Parameters<typeof getOAuthProviderApi>[0]

export function activeToken(ctx: Context, token: string) {
  const plugin = ctx.context.getPlugin("oauth-provider")
  ok(plugin)
  return getOAuthProviderApi(ctx, plugin.options).requireActiveAccessToken(token)
}

const approvalOf = (userId: string, clientId: string) =>
  and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId))

// Better Auth checks the approval only when authorizing, so every token use checks it too.
export async function isApproved(db: Db, userId: string, clientId: string) {
  const [row] = await db
    .select({ id: oauthConsent.id })
    .from(oauthConsent)
    .where(approvalOf(userId, clientId))
    .limit(1)
  return row !== undefined
}

async function deleteGrant(db: Db, userId: string, clientId: string) {
  // Pending codes keep their owner and client only inside the row's JSON.
  const code = JSON.stringify({
    type: "authorization_code",
    userId,
    query: { client_id: clientId },
  })
  await db.transaction(async (tx) => {
    await tx
      .delete(verification)
      .where(
        sql`case when pg_input_is_valid(${verification.value}, 'jsonb') then ${verification.value}::jsonb @> ${code}::jsonb else false end`,
      )
    await tx
      .delete(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId)))
    await tx
      .delete(oauthAccessToken)
      .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId)))
  })
}

export const connectionsOf = (db: Db, userId: string) =>
  db
    .selectDistinctOn([oauthConsent.clientId], {
      clientId: oauthConsent.clientId,
      name: oauthClient.name,
      approvedAt: oauthConsent.createdAt,
    })
    .from(oauthConsent)
    .innerJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(oauthConsent.clientId, oauthConsent.createdAt)

export const connections = (db: Db) =>
  ({
    id: "connections",
    hooks: {
      before: [
        {
          // Tokens a grant minted while racing a disconnect would otherwise come back to life.
          matcher: (ctx) => ctx.path === "/oauth2/consent",
          handler: createAuthMiddleware(async (ctx) => {
            const session = await getSessionFromCtx(ctx)
            const body = z.object({ oauth_query: z.string() }).safeParse(ctx.body)
            const clientId =
              body.success && new URLSearchParams(body.data.oauth_query).get("client_id")
            if (!session || !clientId || (await isApproved(db, session.user.id, clientId))) return
            await deleteGrant(db, session.user.id, clientId)
          }),
        },
      ],
      after: [
        {
          // A refresh or code exchange can pass its checks just before a disconnect and insert its
          // tokens after it. The disconnect removes the approval first, so this sees it gone.
          matcher: (ctx) => ctx.path === "/oauth2/token",
          handler: createAuthMiddleware(async (ctx) => {
            const issued = z.object({ access_token: z.string() }).safeParse(ctx.context.returned)
            if (!issued.success) return
            const { sub, client_id } = await activeToken(ctx, issued.data.access_token)
            if (typeof sub !== "string" || typeof client_id !== "string")
              throw new APIError("BAD_REQUEST", { error: "invalid_grant" })
            if (await isApproved(db, sub, client_id)) return
            await deleteGrant(db, sub, client_id)
            throw new APIError("BAD_REQUEST", {
              error: "invalid_grant",
              error_description: "The owner disconnected this client.",
            })
          }),
        },
      ],
    },
    endpoints: {
      listConnections: createAuthEndpoint(
        "/connections",
        { method: "GET", use: [sessionMiddleware] },
        async (ctx) => {
          return ctx.json({ items: await connectionsOf(db, ctx.context.session.user.id) })
        },
      ),
      disconnect: createAuthEndpoint(
        "/connections/disconnect",
        { method: "POST", body: z.object({ clientId: z.string() }), use: [sessionMiddleware] },
        async (ctx) => {
          const userId = ctx.context.session.user.id
          // Its own commit, before the tokens go: a grant racing this then finds no approval.
          await db.delete(oauthConsent).where(approvalOf(userId, ctx.body.clientId))
          await deleteGrant(db, userId, ctx.body.clientId)
          return ctx.json({})
        },
      ),
    },
  }) satisfies BetterAuthPlugin
