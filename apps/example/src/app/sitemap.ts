import type { MetadataRoute } from "next"
import { env } from "../env"

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${env.appOrigin}/` }, { url: `${env.appOrigin}/docs` }]
}
