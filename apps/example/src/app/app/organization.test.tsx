import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest"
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
const nameField = () => screen.findByRole<HTMLInputElement>("textbox", { name: "Name" })
const saveButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" })
const list = (...names: string[]) =>
  Response.json({ items: names.map((name) => ({ id: crypto.randomUUID(), name })) })

test("a failed load says so, and one retry at a time shows the name", async () => {
  const retry = Promise.withResolvers<Response>()
  send.mockResolvedValueOnce(problem(500)).mockReturnValueOnce(retry.promise)
  render(<Organization />)
  expect(screen.getByRole("status").textContent).toBe("Loading…")
  expect((await screen.findByRole("alert")).textContent).toBe("Not now.")

  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Try again" })
  act(() => button.focus())
  fireEvent.click(button)
  fireEvent.click(button)
  await waitFor(() => expect(button.ariaDisabled).toBe("true"))
  expect(screen.queryByRole("alert")).toBeNull()
  retry.resolve(list("Acme"))
  const input = await nameField()
  expect(input.value).toBe("Acme")
  expect(document.activeElement).toBe(input)
  expect(send.mock.calls.map(([path]) => path)).toEqual(Array(2).fill("/api/v1/organizations"))
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull()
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

test("a slow retry does not hold back a failed sign-out", async () => {
  send.mockResolvedValueOnce(problem(500)).mockReturnValueOnce(new Promise(() => {}))
  signOut.mockResolvedValue({ error: {} })
  render(
    <>
      <SignIn email="a@example.com" />
      <Organization />
    </>,
  )
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }))
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign out" })))
  expect(screen.getByRole("alert").textContent).toBe("Sign-out failed.")
})

test("the next owner never sees the previous owner's organization", async () => {
  send.mockResolvedValueOnce(list("Acme")).mockReturnValueOnce(new Promise(() => {}))
  const { rerender } = render(<Organization key="a" />)
  await nameField()
  rerender(<Organization key="b" />)
  expect(screen.getByRole("status").textContent).toBe("Loading…")
})

test("returning to the tab does not load again", async () => {
  send.mockImplementation(async () => list("Acme"))
  render(<Organization />)
  await nameField()
  await act(async () => window.dispatchEvent(new Event("visibilitychange")))
  expect(send).toHaveBeenCalledTimes(1)
})

test("a load that gets no answer ends in an error and a retry", async () => {
  const deadline = new AbortController()
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
  onTestFinished(() => timeout.mockRestore())
  send.mockImplementation(
    (_, init) =>
      new Promise((_, reject) =>
        init?.signal?.addEventListener("abort", () => reject(new Error("timeout"))),
      ),
  )
  render(<Organization />)
  await waitFor(() => expect(send).toHaveBeenCalledTimes(1))
  deadline.abort()
  expect((await screen.findByRole("alert")).textContent).toContain("Try again.")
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
  render(<Organization />)
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
  // TanStack Query shows a result a timer later.
  await act(() => new Promise((done) => setTimeout(done)))
  expect(screen.queryByRole("alert")).toBeNull()
})

async function typeName(name: string) {
  const input = await nameField()
  await act(async () => fireEvent.change(input, { target: { value: name } }))
  return input
}

test.each(["", "a".repeat(101)])(
  "the invalid name %j is refused before any update, and the field says why",
  async (name) => {
    send.mockResolvedValueOnce(list("Acme"))
    render(<Organization />)
    const input = await typeName(name)
    await act(async () => fireEvent.click(saveButton()))
    const alert = screen.getByRole("alert")
    expect(alert.textContent).toBe("Enter 1 to 100 characters.")
    expect(input.ariaInvalid).toBe("true")
    expect(input.getAttribute("aria-describedby")).toBe(alert.id)
    expect(document.activeElement).toBe(input)
    expect(send).toHaveBeenCalledTimes(1)

    await typeName("Acme Labs")
    expect(screen.queryByRole("alert")).toBeNull()
  },
)

test("a failed save keeps the typed name, and one retry at a time saves it", async () => {
  const id = crypto.randomUUID()
  const retry = Promise.withResolvers<Response>()
  send
    .mockResolvedValueOnce(Response.json({ items: [{ id, name: "Acme" }] }))
    .mockResolvedValueOnce(problem(500))
    .mockResolvedValueOnce(problem(500))
    .mockReturnValueOnce(retry.promise)
  render(<Organization />)
  const input = await typeName("  Acme Labs  ")
  fireEvent.click(saveButton())
  const alert = await screen.findByRole("alert")
  expect(alert.textContent).toBe("Not now.")
  expect(input.value).toBe("  Acme Labs  ")

  // Screen readers announce the same error again only in a new alert.
  fireEvent.click(saveButton())
  expect(await screen.findByRole("alert")).not.toBe(alert)

  fireEvent.click(saveButton())
  fireEvent.click(saveButton())
  expect(saveButton().ariaDisabled).toBe("true")
  expect(input.readOnly).toBe(true)
  expect(screen.getByText("Saving…")).toBeTruthy()
  expect(screen.queryByRole("alert")).toBeNull()
  retry.resolve(Response.json({ id, name: "Acme Labs" }))
  expect(await screen.findByText("Saved.")).toBeTruthy()
  expect(input.value).toBe("Acme Labs")
  expect(send).toHaveBeenCalledTimes(4)
  expect(send).toHaveBeenLastCalledWith(
    `/api/v1/organizations/${id}`,
    expect.objectContaining({ method: "PUT", body: JSON.stringify({ name: "Acme Labs" }) }),
  )

  await typeName("Acme")
  expect(screen.queryByText("Saved.")).toBeNull()
})

test.each([
  ["#/name", "Taken.", true],
  ["#/other", "Not now.", false],
])("an API error for %s shows %j, and the next save works", async (pointer, shown, onField) => {
  const refused = { title: "Problem", status: 422, detail: "Not now." }
  send
    .mockResolvedValueOnce(list("Acme"))
    .mockResolvedValueOnce(
      Response.json({ ...refused, errors: [{ detail: "Taken.", pointer }] }, { status: 422 }),
    )
    .mockResolvedValueOnce(Response.json({ id: crypto.randomUUID(), name: "Acme" }))
  render(<Organization />)
  const input = await nameField()
  fireEvent.click(saveButton())
  const alert = await screen.findByRole("alert")
  expect(alert.textContent).toBe(shown)
  expect(input.getAttribute("aria-describedby")).toBe(onField ? alert.id : null)
  expect(document.activeElement === input).toBe(onField)

  fireEvent.click(saveButton())
  expect(await screen.findByText("Saved.")).toBeTruthy()
})

test("typing clears an API error", async () => {
  send.mockResolvedValueOnce(list("Acme")).mockResolvedValueOnce(problem(500))
  render(<Organization />)
  await nameField()
  fireEvent.click(saveButton())
  await screen.findByRole("alert")
  await typeName("Acme Labs")
  expect(screen.queryByRole("alert")).toBeNull()
})

test("a slow save does not hold back a failed sign-out", async () => {
  send.mockResolvedValueOnce(list("Acme")).mockReturnValueOnce(new Promise(() => {}))
  signOut.mockResolvedValue({ error: {} })
  render(
    <>
      <SignIn email="a@example.com" />
      <Organization />
    </>,
  )
  await nameField()
  fireEvent.click(saveButton())
  await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
  await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign out" })))
  expect(screen.getByRole("alert").textContent).toBe("Sign-out failed.")
})

test("a save after the session ended elsewhere leaves the page and says so", async () => {
  const replace = vi.fn()
  vi.stubGlobal("location", { replace })
  send.mockResolvedValueOnce(list("Acme")).mockResolvedValueOnce(problem(401))
  render(<Organization />)
  await nameField()
  fireEvent.click(saveButton())
  await waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith("/app?error=session_ended"))
})
