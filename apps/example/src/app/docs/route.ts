import { openapiPath } from "@apps/api"

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>API reference</title>
    <style>
      body { margin: 0 }
      :has(> a[href="https://redocly.com/redoc/"]) { display: none }
    </style>
  </head>
  <body>
    <redoc spec-url="${openapiPath}" disable-telemetry="true"></redoc>
    <script type="module" src="/docs/redoc.js"></script>
  </body>
</html>
`

export const GET = () =>
  new Response(page, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      // Redoc has no option to drop its logo, which would tell its CDN about every visit.
      "Content-Security-Policy": "img-src 'self' data:",
    },
  })
