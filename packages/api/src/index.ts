import { OpenAPIHono } from "@hono/zod-openapi"
import { organizationRoutes } from "./organizations"

export * from "./organizations"
export { unauthenticatedProblem } from "./http"

export function openApiDocument() {
  const app = new OpenAPIHono()
  app.openAPIRegistry.registerComponent("securitySchemes", "bearer", {
    type: "http",
    scheme: "bearer",
    description: "Web clients may send their session cookie instead.",
  })
  for (const route of organizationRoutes) app.openAPIRegistry.registerPath(route)
  return app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: { title: "Organizations", version: "1" },
    servers: [{ url: "/api/v1" }],
    security: [{ bearer: [] }],
  })
}
