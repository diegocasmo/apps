import { createRoute } from "@hono/zod-openapi"
import { z } from "zod"
import {
  bearerChallenge,
  crossSiteProblem,
  malformedBodyProblem,
  noStore,
  problem,
  problemResponse,
  serverErrorProblem,
  unauthenticatedProblem,
  unsupportedMediaTypeProblem,
} from "./http"

const exampleId = "0194f0a6-3b1c-7d2e-9f40-5a6b7c8d9e0f"
const id = z.uuid().meta({ example: exampleId })

export const organizationName = z.string().trim().min(1).max(100).meta({
  description: "Trimmed, then 1 to 100 characters.",
  example: "Acme",
})

// Loose, so adding a response field stays compatible for strict clients.
export const organization = z
  .looseObject({ id, name: organizationName })
  .meta({ id: "Organization", example: { id: exampleId, name: "Acme" } })

export const organizationUpdate = z
  .strictObject({ name: organizationName })
  .meta({ id: "OrganizationUpdate", example: { name: "Acme Labs" } })

const organizationList = z
  .looseObject({
    items: z.array(organization),
    next: z.string().optional().meta({
      format: "uri-reference",
      description: "Present when more items exist. GET this URL for the next page.",
    }),
  })
  .meta({ id: "OrganizationList", example: { items: [{ id: exampleId, name: "Acme" }] } })

const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } })

const unauthenticated = problemResponse("Unauthenticated", unauthenticatedProblem, {
  "WWW-Authenticate": z.string().meta({
    description:
      'Adds `error="invalid_token"` when the request sent a token. Refresh it, then retry.',
    example: bearerChallenge(),
  }),
})

export const organizationNotFound = problem(
  404,
  "No organization was found with this ID. List yours with GET /api/v1/organizations.",
)

const serverError = problemResponse("The request failed on our side", serverErrorProblem)

const notFound = problemResponse(
  "No organization was found with this ID, including one that belongs to another owner.",
  organizationNotFound,
)

// Any string, so a malformed ID gets the same 404 as an ID that isn't yours.
const params = z.object({ id: z.string().meta({ format: "uuid", example: exampleId }) })

export const listOrganizations = createRoute({
  operationId: "listOrganizations",
  method: "get",
  path: "/organizations",
  summary: "List the caller's organizations",
  responses: {
    200: {
      description: "The caller's organizations",
      headers: noStore,
      content: json(organizationList),
    },
    401: unauthenticated,
    500: serverError,
  },
})

export const getOrganization = createRoute({
  operationId: "getOrganization",
  method: "get",
  path: "/organizations/{id}",
  summary: "Read one of the caller's organizations",
  request: { params },
  responses: {
    200: { description: "The organization", headers: noStore, content: json(organization) },
    401: unauthenticated,
    404: notFound,
    500: serverError,
  },
})

export const updateOrganization = createRoute({
  operationId: "updateOrganization",
  method: "put",
  path: "/organizations/{id}",
  summary: "Update one of the caller's organizations",
  description: "Send every editable field. The ID stays the same.",
  request: { params, body: { required: true, content: json(organizationUpdate) } },
  responses: {
    200: { description: "The updated organization", headers: noStore, content: json(organization) },
    400: problemResponse("The body isn't valid JSON", malformedBodyProblem),
    401: unauthenticated,
    403: problemResponse(
      "The write carries cookies but didn't come from this app's own origin",
      crossSiteProblem,
    ),
    404: notFound,
    415: problemResponse("The body isn't JSON", unsupportedMediaTypeProblem),
    422: problemResponse(
      "A field breaks a rule, or the body has a field that isn't editable",
      problem(422, "Send only name, with 1 to 100 characters after trimming."),
    ),
    500: serverError,
  },
})

export const organizationRoutes = [listOrganizations, getOrganization, updateOrganization]
