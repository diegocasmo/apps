import { authenticateSession } from "@apps/auth"
import { createApi } from "@apps/api"
import { getAuth } from "../../../../auth"
import { env } from "../../../../env"

const api = createApi({
  appOrigin: env.appOrigin,
  authenticate: (headers) => authenticateSession(getAuth(), headers),
})

// Next answers a method this file doesn't export with its own 405, before the API runs.
function handle(request: Request) {
  return api.fetch(request)
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE }
