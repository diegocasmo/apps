import type { MetadataRoute } from "next"
import { env } from "../env"

// Pages kept out of search send noindex, which a crawler only sees on a page it may fetch.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: `${env.appOrigin}/sitemap.xml`,
  }
}
