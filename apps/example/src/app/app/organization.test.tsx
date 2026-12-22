import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { SignIn } from "../sign-in"
import { Organization } from "./organization"

const signOut = vi.hoisted(() => vi.fn())
vi.mock("../../auth-client", () => ({ authClient: { signOut } }))

const send = vi.fn<typeof fetch>()
beforeEach(() => {
  send.mockReset()
  vi.stubGlobal("fetch", send)
})
afterEach(() => vi.unstubAllGlobals())

const problem = (status: number) =>
  Response.json({ title: "Problem", status, detail: "Not now." }, { status })
const list = (...names: string[]) =>
  Response.json({ items: names.map((name) => ({ id: crypto.randomUUID(), name })) })

test("a failed load says so, and one retry at a time shows the name", async () => {
  const retry = Promise.withResolvers<Response>()
  send.mockResolvedValueOnce(problem(500)).mockReturnValueOnce(retry.promise)
  render(<Organization />)
  expect(screen.getByRole("status").textContent).toBe("Loading…")
  expect((await screen.findByRole("alert")).textContent).toBe("Not now.")

  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Try again" })
  fireEvent.click(button)
  expect(button.ariaDisabled).toBe("true")
  expect(screen.queryByRole("alert")).toBeNull()
  fireEvent.click(button)
  await act(async () => retry.resolve(list("Acme")))
  expect(send.mock.calls.map(([path]) => path)).toEqual(Array(2).fill("/api/v1/organizations"))
  expect(screen.getByRole("status").textContent).toBe("Acme")
  expect(screen.queryByRole("button")).toBeNull()
})

test("a slow load does not hold back a failed sign-out", async () => {
  send.mockReturnValue(new Promise(() => {}))
  signOut.mockResolvedValue({ error: {} })
  render(
    <>
      <SignIn email="a@example.com" />
      <Organization />
    </>,
  )
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign out" })))
  expect(screen.getByRole("alert").textContent).toBe("Sign-out failed.")
})

test("an owner without an organization is told so", async () => {
  send.mockResolvedValue(list())
  render(<Organization />)
  expect(await screen.findByText("No organization found.")).toBeTruthy()
})

test("a session that ended elsewhere reloads the page", async () => {
  const reload = vi.fn()
  vi.stubGlobal("location", { reload })
  send.mockResolvedValue(problem(401))
  await act(async () => render(<Organization />))
  expect(reload).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole("alert")).toBeNull()
})
