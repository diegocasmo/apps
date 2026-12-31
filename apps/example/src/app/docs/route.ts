import { openapiPath } from "@apps/api"
import { html } from "hono/html"
import { env } from "../../env"
import { product, shareImage } from "../../product"

const title = `${product.name} API reference`
const description = `Sign in from a terminal, call the ${product.name} API and see every operation.`
const url = `${env.appOrigin}/docs`

// Redoc replaces the summary. Google reads only the first 2 MB of a script, less than Redoc.
const page = await html`<!doctype html>
  <html lang="en">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>${title}</title>
      <meta name="description" content="${description}" />
      <link rel="canonical" href="${url}" />
      <meta property="og:type" content="website" />
      <meta property="og:url" content="${url}" />
      <meta property="og:title" content="${title}" />
      <meta property="og:description" content="${description}" />
      <meta property="og:image" content="${env.appOrigin}${shareImage.url}" />
      <meta property="og:image:width" content="${shareImage.width}" />
      <meta property="og:image:height" content="${shareImage.height}" />
      <meta property="og:image:alt" content="${shareImage.alt}" />
      <meta name="twitter:card" content="summary_large_image" />
      <style>
        body {
          margin: 0;
        }
        :has(> a[href="https://redocly.com/redoc/"]) {
          display: none;
        }
      </style>
    </head>
    <body>
      <redoc spec-url="${openapiPath}" disable-telemetry="true">
        <h1>${title}</h1>
        <p>${description}</p>
        <p><a href="${openapiPath}">OpenAPI description</a></p>
      </redoc>
      <script type="module" src="/docs/redoc.js"></script>
    </body>
  </html> `

export const GET = () =>
  new Response(page, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Redoc has no option to drop its logo, which would tell its CDN about every visit.
      "Content-Security-Policy": "img-src 'self' data:",
    },
  })
