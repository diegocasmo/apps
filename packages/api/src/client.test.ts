import { expect, expectTypeOf, test } from "vitest"
import type { z } from "zod"
import { createClient, type Result, type Send } from "./client"
import type { organization } from "./organization-schemas"

test.each<[string, Send]>([
  ["a network failure", () => Promise.reject(new TypeError("fetch failed"))],
  ["a proxy's error page", () => new Response("<html>", { status: 502 })],
  ["an error that isn't a problem", () => Response.json({ message: "no" }, { status: 502 })],
  ["a response of the wrong shape", () => Response.json({ items: [] })],
])("%s is an error without a status", async (_, send) => {
  const { data, error } = await createClient(send).updateOrganization("x", { name: "Acme" })
  expect(data).toBeUndefined()
  expect(error?.detail).toMatch(/no usable answer.*was saved/)
  expect(error).not.toHaveProperty("status")
})

test("an ID can't change which operation is called", async () => {
  const paths: string[] = []
  const client = createClient((path) => {
    paths.push(path)
    return Response.error()
  })
  for (const id of ["", ".", "..", "../organizations"]) {
    expect((await client.getOrganization(id)).error).toBeDefined()
  }
  expect(paths).toEqual(["/api/v1/organizations/..%2Forganizations"])
})

test("calls are typed by the API's schemas", () => {
  type Client = ReturnType<typeof createClient>
  expectTypeOf<Parameters<Client["updateOrganization"]>[1]>().toEqualTypeOf<{ name: string }>()
  expectTypeOf<Awaited<ReturnType<Client["getOrganization"]>>>().toEqualTypeOf<
    Result<z.output<typeof organization>>
  >()
})
