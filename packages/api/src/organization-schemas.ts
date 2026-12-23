import { z } from "zod"

// Apart from the routes, so a browser that imports these doesn't load the OpenAPI library.
export const exampleId = "0194f0a6-3b1c-7d2e-9f40-5a6b7c8d9e0f"
const id = z.uuid().meta({ example: exampleId })

export const nameLength = "Enter 1 to 100 characters."

export const organizationName = z
  .string()
  .trim()
  .min(1, nameLength)
  .max(100, nameLength)
  // PostgreSQL can't store it in text.
  .refine((name) => !name.includes("\0"), "Remove the NUL character.")
  .meta({
    description: "Trimmed, then 1 to 100 characters, without NUL (U+0000).",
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
