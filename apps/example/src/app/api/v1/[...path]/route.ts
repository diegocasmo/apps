import { authenticateSession } from "@apps/auth"
import { createApi } from "@apps/api/server"
import { getAuth } from "../../../../auth"
import { getDb } from "../../../../db"
import { env } from "../../../../env"

const api = createApi({
  appOrigin: env.appOrigin,
  authenticate: (headers) => authenticateSession(getAuth(), headers),
  db: getDb,
})

// Next answers a method this file doesn't export with its own 405, before the API runs.
function handle(request: Request) {
  return api.fetch(request)
}

export {
  handle as GET,
  handle as POST,
  handle as PUT,
  handle as PATCH,
  handle as DELETE,
  handle as OPTIONS,
}
