import { createRoute } from "@hono/zod-openapi";
import { z } from "zod";
import { problem, problemResponse, noStore } from "./http";

const exampleId = "0194f0a6-3b1c-7d2e-9f40-5a6b7c8d9e0f";
const id = z.uuid().meta({ example: exampleId });

export const organizationName = z
  .string()
  // Matching control characters is the point here. Checked before trimming, so a tab
  // or newline at either end is rejected, not removed.
  // oxlint-disable-next-line no-control-regex
  .regex(/^[^\u0000-\u001F\u007F-\u009F]*$/, "Remove control characters.")
  .trim()
  .min(1)
  .max(100)
  .meta({
    description: "No control characters. Trimmed, then 1 to 100 characters.",
    example: "Acme",
  });

// Loose, so adding a response field stays compatible for strict clients.
export const organization = z
  .looseObject({ id, name: organizationName })
  .meta({ id: "Organization", example: { id: exampleId, name: "Acme" } });

export const organizationPatch = z
  .strictObject({ name: organizationName })
  .meta({ id: "OrganizationPatch", example: { name: "Acme Labs" } });

const organizationList = z
  .looseObject({
    items: z.array(organization),
    next: z.string().optional().meta({
      format: "uri-reference",
      description: "Present when more items exist. GET this URL for the next page.",
    }),
  })
  .meta({ id: "OrganizationList", example: { items: [{ id: exampleId, name: "Acme" }] } });

const json = <T extends z.ZodType>(schema: T) => ({ "application/json": { schema } });

const unauthenticated = problemResponse(
  "Unauthenticated",
  problem(401, "Sign in, or send a valid Bearer token in the Authorization header."),
  { "WWW-Authenticate": z.string().meta({ example: "Bearer" }) },
);

const notFound = problemResponse(
  "No organization with this ID is yours. This includes IDs that don't exist.",
  problem(404, "No organization with this ID is yours. List yours with GET /api/v1/organizations."),
);

// Any string, so a malformed ID gets the same 404 as an ID that isn't yours.
const params = z.object({ id: z.string().meta({ format: "uuid", example: exampleId }) });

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
  },
});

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
  },
});

export const renameOrganization = createRoute({
  operationId: "renameOrganization",
  method: "patch",
  path: "/organizations/{id}",
  summary: "Rename one of the caller's organizations",
  description: "The ID stays the same.",
  request: {
    params,
    body: {
      required: true,
      content: { "application/merge-patch+json": { schema: organizationPatch } },
    },
  },
  responses: {
    200: { description: "The renamed organization", headers: noStore, content: json(organization) },
    400: problemResponse(
      "The body isn't valid JSON",
      problem(400, 'Send a JSON object such as {"name": "Acme Labs"}.'),
    ),
    401: unauthenticated,
    404: notFound,
    415: problemResponse(
      "The body has the wrong media type",
      problem(415, "Send the body with Content-Type: application/merge-patch+json."),
      { "Accept-Patch": z.literal("application/merge-patch+json") },
    ),
    422: problemResponse(
      "The name breaks a rule, or the body has a field other than name",
      problem(
        422,
        "Send only name: 1 to 100 characters after trimming, with no control characters.",
      ),
    ),
  },
});

export const organizationRoutes = [listOrganizations, getOrganization, renameOrganization];
