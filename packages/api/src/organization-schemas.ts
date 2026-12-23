import { z } from "zod"

// Apart from the routes, so a browser that imports these doesn't load the OpenAPI library.
export const exampleId = "0194f0a6-3b1c-7d2e-9f40-5a6b7c8d9e0f"
const id = z.uuid().meta({ example: exampleId })

const nameLimits = { min: 1, max: 100 }
export const nameLength = `${nameLimits.min} to ${nameLimits.max} characters`
export const nameLengthError = `Enter ${nameLength}.`

export const organizationName = z
  .string()
  .trim()
  .min(nameLimits.min, nameLengthError)
  .max(nameLimits.max, nameLengthError)
  // PostgreSQL can't store it in text.
  .refine((name) => !name.includes("\0"), "Remove the NUL character.")
  .meta({
    description: `Trimmed, then ${nameLength}, without NUL (U+0000).`,
    example: "Acme",
  })

// Loose, so adding a response field stays compatible for strict clients.
export const organization = z
  .looseObject({ id, name: organizationName })
  .meta({ id: "Organization", example: { id: exampleId, name: "Acme" } })

export const organizationUpdate = z
  .strictObject({ name: organizationName })
  .meta({ id: "OrganizationUpdate", example: { name: "Acme Labs" } })

export const organizationList = z
  .looseObject({
    items: z.array(organization),
    next: z.string().optional().meta({
      format: "uri-reference",
      description: "Present when more items exist. GET this URL for the next page.",
    }),
  })
  .meta({ id: "OrganizationList", example: { items: [{ id: exampleId, name: "Acme" }] } })
