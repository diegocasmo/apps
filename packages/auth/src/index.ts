import { betterAuth, type BetterAuthPlugin } from "better-auth"
import { isAPIError } from "better-auth/api"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { and, eq } from "drizzle-orm"
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core"
import { membership, organization } from "./organization"
import * as schema from "./schema"

type Db = PgDatabase<PgQueryResultHKT>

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
      const [owned] = await tx
        .select({ id: membership.id })
        .from(membership)
        .where(and(eq(membership.userId, userId), eq(membership.role, "owner")))
      if (owned) return
      const [created] = await tx
        .insert(organization)
        .values({ name: "My organization" })
        .returning({ id: organization.id })
      await tx.insert(membership).values({ userId, organizationId: created!.id, role: "owner" })
    })
  } catch (error) {
    // A concurrent sign-in created it first, and the rollback dropped this organization.
    const cause = (error as { cause?: { code?: string; constraint?: string } }).cause
    if (cause?.code !== "23505" || cause.constraint !== "membership_owner_per_user_uidx")
      throw error
  }
}

// Better Auth serves about 30 routes. Serve only those the app uses, so an upgrade or plugin
// can't add one, such as a route that changes organizations or memberships.
const served = new Set(["/sign-in/social", "/callback/google", "/sign-out", "/error"])

export function createAuth({ db, baseURL, secret, google }: AuthSettings) {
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
    plugins: [accountIdentity],
  })
  const { handler } = auth
  // fetch is Better Auth's other name for handler.
  auth.handler = auth.fetch = async (request) =>
    served.has(new URL(request.url).pathname.replace(/^\/api\/auth/, ""))
      ? handler(request)
      : new Response(null, { status: 404 })
  return auth
}

export async function authenticateSession(auth: ReturnType<typeof createAuth>, headers: Headers) {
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
