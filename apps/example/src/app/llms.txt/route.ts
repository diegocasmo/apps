import { llmsTxt } from "@apps/api/llms"
import { env } from "../../env"
import { product } from "../../product"

export const GET = () => llmsTxt(product.name, env.appOrigin)
