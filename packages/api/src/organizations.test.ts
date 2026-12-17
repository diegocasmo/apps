import { describe, expect, test } from "vitest";
import { openApiDocument } from ".";
import { organizationName, organizationRoutes } from "./organizations";

describe("organizationName", () => {
  test("trims and accepts 1 to 100 characters", () => {
    expect(organizationName.parse("  Acme  ")).toBe("Acme");
    expect(organizationName.safeParse("a".repeat(100)).success).toBe(true);
  });

  test.each(["   ", "a".repeat(101), "\tAcme", "Ac\u009Fme"])("rejects %j", (name) => {
    expect(organizationName.safeParse(name).success).toBe(false);
  });
});

test("each error example matches its status", () => {
  for (const route of organizationRoutes) {
    for (const [status, response] of Object.entries(route.responses)) {
      const [media]: { example?: { status: number } }[] = Object.values(response.content);
      const example = media?.example;
      if (example) expect(example.status, `${route.path} ${status}`).toBe(Number(status));
    }
  }
});

// A failure here means the published contract changed: check it against "HTTP API" in the
// README before updating the snapshot.
test("the OpenAPI document", async () => {
  await expect(JSON.stringify(openApiDocument(), null, 2) + "\n").toMatchFileSnapshot(
    "openapi.json",
  );
});
