import { apiCatalog } from "@apps/api/catalog"
import { env } from "../../../env"

export const GET = () => apiCatalog(env.appOrigin)
