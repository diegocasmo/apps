import { createApi } from "@apps/api/server"
import { authenticate } from "@apps/auth"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"

export const api = createApi({
  title: "Example",
  appOrigin: env.appOrigin,
  authenticate: (headers) => authenticate(getAuth(), headers),
  db: getDb,
})
