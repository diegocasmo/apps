import { authenticateMcp } from "@apps/auth"
import { createMcp } from "@apps/mcp"
import { api } from "./api"
import { getAuth } from "./auth"
import { env } from "./env"
import { product } from "./product"

export const mcp = createMcp({
  title: product.name,
  appOrigin: env.appOrigin,
  authenticate: (headers) => authenticateMcp(getAuth(), headers),
  api,
})
