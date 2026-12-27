import { mcpResourceMetadata } from "@apps/mcp"
import { env } from "../../../../env"

export const GET = () => mcpResourceMetadata(env.appOrigin)
