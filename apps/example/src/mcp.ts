import { authenticateMcp } from "@apps/auth"
import { createMcp } from "@apps/mcp"
import { api } from "./api"
import { getAuth } from "./auth"
import { env } from "./env"

export const mcp = createMcp({
  title: "Example",
  appOrigin: env.appOrigin,
  authenticate: (headers) => authenticateMcp(getAuth(), headers),
  api,
})
