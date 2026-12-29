import { llmsTxt } from "@apps/api/llms"
import { env } from "../../env"

export const GET = () => llmsTxt("Example", env.appOrigin)
