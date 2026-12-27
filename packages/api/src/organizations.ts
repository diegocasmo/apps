import { createRoute } from "@hono/zod-openapi"
import { z } from "zod"
import {
  apiPath,
  bearerChallenge,
  crossSiteProblem,
  malformedBodyProblem,
  noStore,
  problem,
  problemResponse,
  serverErrorProblem,
  tooLargeProblem,
  unauthenticatedProblem,
  unsupportedMediaTypeProblem,
} from "./http"
import {
  exampleId,
  nameMessage,
  organization,
  organizationList,
  organizationUpdate,
} from "./organization-schemas"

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
  `No organization was found with this ID. List yours with GET ${apiPath}/organizations.`,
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
    413: problemResponse("The body is too large", tooLargeProblem),
    415: problemResponse("The body isn't JSON", unsupportedMediaTypeProblem),
    422: problemResponse("A field breaks a rule, or the body has a field that isn't editable", {
      ...problem(422, "Send only name, and fix each problem listed in errors."),
      errors: [{ detail: nameMessage, pointer: "#/name" }],
    }),
    500: serverError,
  },
})

export const organizationRoutes = [listOrganizations, getOrganization, updateOrganization]
