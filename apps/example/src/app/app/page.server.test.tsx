import { prerender } from "react-dom/static"
import { expect, test, vi } from "vitest"
import App, { generateMetadata } from "./page"

const getSession = vi.hoisted(() => vi.fn())
vi.mock("next/headers", () => ({ headers: async () => new Headers() }))
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }))
vi.mock("../../auth", () => ({ getAuth: () => ({ api: { getSession } }) }))
vi.mock("../../db", () => ({ getDb: () => undefined }))
vi.mock("@apps/auth", () => ({ connectionsOf: async () => [] }))

async function html(searchParams = {}) {
  const page = await App({ searchParams: Promise.resolve(searchParams) })
  return new Response((await prerender(page)).prelude).text()
}

test("a signed-out visitor gets only sign-in, and never text from the address", async () => {
  getSession.mockResolvedValue(null)
  const page = await html({ error: "injected", error_description: "injected" })
  expect(page).toContain("Sign in with Google")
  expect(page).toContain("Something went wrong")
  expect(page).not.toContain("injected")
  expect(page).not.toContain("Organization")
})

test("a signed-in owner gets their organization, connected clients and sign-out", async () => {
  getSession.mockResolvedValue({ user: { id: "a", email: "a@example.com" } })
  const page = await html({ error: "x" })
  for (const text of ["a@example.com", "Sign out", "Organization", "Connected clients"])
    expect(page).toContain(text)
  expect(page).toContain("Something went wrong")
})

test("a session that ended says nothing was saved", async () => {
  getSession.mockResolvedValue(null)
  expect(await html({ error: "session_ended" })).toContain("Nothing was saved.")
})

test("a failure is in the title, which screen readers read on load", async () => {
  const searchParams = Promise.resolve({ error: "injected" })
  expect(await generateMetadata({ searchParams })).toEqual({
    title: "Something went wrong",
    robots: { index: false },
  })
})
