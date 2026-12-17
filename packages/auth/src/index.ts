import { betterAuth, type BetterAuthPlugin } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import * as schema from "./schema";

export type AuthSettings = {
  db: Parameters<typeof drizzleAdapter>[0];
  baseURL: string;
  secret: string;
  google: { clientId: string; clientSecret: string };
};

// Better Auth finds an account by this pair and fails sign-in when two rows match,
// but its own schema doesn't enforce it. Declared here so `auth:generate` keeps it.
const accountIdentity = {
  id: "account-identity",
  schema: {
    account: { fields: {}, indexes: [{ fields: ["providerId", "accountId"], unique: true }] },
  },
} satisfies BetterAuthPlugin;

export function createAuth({ db, baseURL, secret, google }: AuthSettings) {
  return betterAuth({
    baseURL,
    secret,
    // Postgres creates every ID; `auth:generate` makes its default UUIDv7. Better Auth still
    // supplies some verification IDs itself, derived from a hash so repeats can be detected.
    advanced: { database: { generateId: "uuid" } },
    // Google says to identify people by their Google ID, since an email can pass to someone
    // else. Linking by email would hand a reassigned address the previous owner's account.
    account: { accountLinking: { disableImplicitLinking: true } },
    // Without a transaction, a failed account insert leaves its new user behind.
    database: drizzleAdapter(db, { provider: "pg", schema, transaction: true }),
    socialProviders: {
      google: {
        ...google,
        // Sign-in needs only who the person is: Google's ID and email.
        disableDefaultScope: true,
        scope: ["openid", "email"],
        includeGrantedScopes: false,
      },
    },
    // nextCookies must come last.
    plugins: [accountIdentity, nextCookies()],
  });
}
