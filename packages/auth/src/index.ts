import { ok } from "node:assert"
import { betterAuth, type BetterAuthPlugin } from "better-auth"
import { createAuthMiddleware, isAPIError } from "better-auth/api"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { cimd } from "@better-auth/cimd"
import { fetchClientMetadataResource } from "@better-auth/cimd/node"
import { oauthProvider } from "@better-auth/oauth-provider"
import { apiTokens, oauthProviderOptions, tokenResources, type Verified } from "./api-tokens"
import { isDevelopment } from "./development"
import { localSignIn } from "./local-sign-in"
import { membership, organization, ownedBy } from "./organization"
import { connections } from "./connections"

export { connectionsOf } from "./connections"
import { type Db, isUniqueViolation } from "./postgres"
import * as schema from "./schema"

export type AuthSettings = {
  db: Db
  baseURL: string
  secret: string
  google: { clientId: string; clientSecret: string }
}

// Better Auth finds an account by this pair and fails sign-in when two rows match,
// but its own schema doesn't enforce it. Declared here so `auth:generate` keeps it.
const accountIdentity = {
  id: "account-identity",
  schema: {
    account: { fields: {}, indexes: [{ fields: ["providerId", "accountId"], unique: true }] },
  },
} satisfies BetterAuthPlugin

async function ensureOrganization(db: Db, userId: string) {
  try {
    await db.transaction(async (tx) => {
      const [owned] = await tx.select({ id: membership.id }).from(membership).where(ownedBy(userId))
      if (owned) return
      const [created] = await tx
        .insert(organization)
        .values({ name: "My organization" })
        .returning({ id: organization.id })
      ok(created)
      await tx.insert(membership).values({ userId, organizationId: created.id, role: "owner" })
    })
  } catch (error) {
    // A concurrent sign-in created it first, and the rollback dropped this organization.
    if (!isUniqueViolation(error, "membership_owner_per_user_uidx")) throw error
  }
}

// Better Auth serves about 30 routes. Serve only those the app uses, so an upgrade or plugin
// can't add one, such as a route that changes organizations or memberships.
export const servedPaths = [
  "/sign-in/social",
  "/callback/google",
  "/sign-out",
  "/oauth2/authorize",
  "/oauth2/consent",
  "/oauth2/token",
  "/oauth2/revoke",
  "/connections",
  "/connections/disconnect",
] as const
export const localSignInPath = "/sign-in/local"
const served = new Set<string>(servedPaths)

export function createAuth({ db, baseURL, secret, google }: AuthSettings) {
  const local = isDevelopment()
  const paths = local ? new Set([...served, localSignInPath]) : served
  const provider = oauthProviderOptions(baseURL)
  const errorURL = `${baseURL}/app`
  const auth = betterAuth({
    baseURL,
    secret,
    advanced: {
      database: {
        // Postgres creates every ID; `auth:generate` makes its default UUIDv7. Better Auth still
        // supplies some verification IDs itself, derived from a hash so repeats can be detected.
        generateId: "uuid",
        // `auth:generate` drops the columns we don't use, which this check would reject.
        validateSchema: false,
      },
    },
    // Google says to identify people by their Google ID, since an email can pass to someone
    // else. Linking by email would hand a reassigned address the previous owner's account.
    account: {
      accountLinking: { disableImplicitLinking: true },
      // Better Auth always stores Google's tokens; we never use them, so keep them unreadable.
      encryptOAuthTokens: true,
    },
    // Without a transaction, a failed account insert leaves its new user behind.
    database: drizzleAdapter(db, { provider: "pg", schema, transaction: true }),
    // Runs on every sign-in, unlike user.create.after, so a failed attempt is retried by the next.
    databaseHooks: {
      session: { create: { before: (session) => ensureOrganization(db, session.userId) } },
    },
    onAPIError: { errorURL },
    hooks: {
      // Better Auth's own sign-out clears the cookie and reports success even when it can't delete
      // the session, which stays valid. Failing here first keeps the cookie, so a retry works.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-out") return
        const { authCookies, internalAdapter, secret } = ctx.context
        const token = await ctx.getSignedCookie(authCookies.sessionToken.name, secret)
        if (token) await internalAdapter.deleteSession(token)
      }),
    },
    socialProviders: {
      google: {
        ...google,
        // Sign-in needs only who the person is: Google's ID and email.
        disableDefaultScope: true,
        scope: ["openid", "email"],
        includeGrantedScopes: false,
      },
    },
    // No nextCookies: callers return Better Auth's cookies themselves (see auth.db.test.ts).
    plugins: [
      accountIdentity,
      oauthProvider(provider),
      cimd({
        fetchClientMetadataResource,
        // Requires a name, which the consent page shows.
        metadataProfile: "mcp-2026-07-28",
        // Every token check looks its client up, so without this an outage where the document is
        // hosted rejects valid tokens.
        metadataStaleIfError: "24h",
      }),
      apiTokens(tokenResources(baseURL), db),
      connections(db),
      ...(local ? [localSignIn] : []),
    ],
  })
  const { handler } = auth
  // fetch is Better Auth's other name for handler.
  auth.handler = auth.fetch = async (request) => {
    const path = new URL(request.url).pathname.replace(/^\/api\/auth/, "")
    if (!paths.has(path)) return new Response(null, { status: 404 })
    const response = await handler(request)
    // Better Auth answers a failed write here with an empty 500, which is a blank page.
    return path === "/callback/google" && response.status >= 500
      ? Response.redirect(`${errorURL}?error=callback_failed`, 303)
      : response
  }
  return auth
}

export async function authenticate(auth: ReturnType<typeof createAuth>, headers: Headers) {
  const authorization = headers.get("authorization")
  if (authorization === null) return authenticateSession(auth, headers)
  const { userId } = await verifyBearer(auth, authorization, "api")
  return userId
    ? { userId, headers: new Headers() }
    : { userId, headers: new Headers(), error: "invalid_token" as const }
}

// Never reads the cookie: /mcp serves clients the owner approved, not the browser session.
export async function authenticateMcp(
  auth: ReturnType<typeof createAuth>,
  headers: Headers,
): Promise<Verified | { userId: null; error: undefined }> {
  const authorization = headers.get("authorization")
  return authorization === null
    ? { userId: null, error: undefined }
    : verifyBearer(auth, authorization, "mcp")
}

async function verifyBearer(
  auth: ReturnType<typeof createAuth>,
  authorization: string,
  scope: "api" | "mcp",
): Promise<Verified> {
  const token = /^Bearer +(\S+) *$/i.exec(authorization)?.[1]
  return token
    ? auth.api.verifyToken({ body: { token, scope } })
    : { userId: null, error: "invalid_token" }
}

async function authenticateSession(auth: ReturnType<typeof createAuth>, headers: Headers) {
  try {
    const { headers: set, response } = await auth.api.getSession({ headers, returnHeaders: true })
    return { userId: response?.user.id ?? null, headers: set }
  } catch (error) {
    // The session was deleted while being renewed, such as by a concurrent sign-out.
    if (isAPIError(error) && error.statusCode === 401)
      return { userId: null, headers: new Headers() }
    throw error
  }
}
