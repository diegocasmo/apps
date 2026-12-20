import { api } from "../../../../api"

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
