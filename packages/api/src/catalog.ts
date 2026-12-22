export function apiCatalog(appOrigin: string) {
  const linkset = [
    {
      anchor: `${appOrigin}/api/v1`,
      "service-desc": [{ href: `${appOrigin}/api/v1/openapi.json`, type: "application/json" }],
      "service-doc": [{ href: `${appOrigin}/docs`, type: "text/html" }],
    },
  ]
  return Response.json(
    { linkset },
    {
      headers: {
        "Content-Type":
          'application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"',
        // RFC 9727 requires this on HEAD, which Next answers with GET's headers.
        Link: `<${appOrigin}/.well-known/api-catalog>; rel="api-catalog"`,
        "Access-Control-Allow-Origin": "*",
      },
    },
  )
}
