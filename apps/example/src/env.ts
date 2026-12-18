import "server-only"
import { origin, postgresUrl, read, secret, text } from "@apps/env"

export const env = {
  appOrigin: read("APP_ORIGIN", process.env.APP_ORIGIN, origin),
  // Read on first use, so builds and tests run without a database or sign-in secrets.
  databaseUrl: () => read("DATABASE_URL", process.env.DATABASE_URL, postgresUrl),
  authSecret: () => read("BETTER_AUTH_SECRET", process.env.BETTER_AUTH_SECRET, secret),
  google: () => ({
    clientId: read("GOOGLE_CLIENT_ID", process.env.GOOGLE_CLIENT_ID, text),
    clientSecret: read("GOOGLE_CLIENT_SECRET", process.env.GOOGLE_CLIENT_SECRET, text),
  }),
}
