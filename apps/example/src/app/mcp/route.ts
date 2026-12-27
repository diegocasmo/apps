import { mcp } from "../../mcp"

function handle(request: Request) {
  return mcp(request)
}

export { handle as GET, handle as POST, handle as DELETE }
