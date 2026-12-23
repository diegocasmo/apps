import { describe, expect, test } from "vitest"
import { organizationName } from "./organization-schemas"
import { organizationRoutes } from "./organizations"

describe("organizationName", () => {
  test("trims and accepts 1 to 100 characters", () => {
    expect(organizationName.parse("  Acme  ")).toBe("Acme")
    expect(organizationName.safeParse("a".repeat(100)).success).toBe(true)
  })

  test.each(["   ", "a".repeat(101), "a\0b"])("rejects %j", (name) => {
    expect(organizationName.safeParse(name).success).toBe(false)
  })
})

test("each error example matches its status", () => {
  for (const route of organizationRoutes) {
    for (const [status, response] of Object.entries(route.responses)) {
      const [media]: { example?: { status: number } }[] = Object.values(response.content)
      const example = media?.example
      if (example) expect(example.status, `${route.path} ${status}`).toBe(Number(status))
    }
  }
})
