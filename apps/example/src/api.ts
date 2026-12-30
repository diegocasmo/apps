import { createApi } from "@apps/api/server"
import { authenticate } from "@apps/auth"
import { getAuth } from "./auth"
import { getDb } from "./db"
import { env } from "./env"
import { product } from "./product"

export const api = createApi({
  title: product.name,
  appOrigin: env.appOrigin,
  authenticate: (headers) => authenticate(getAuth(), headers),
  db: getDb,
})
