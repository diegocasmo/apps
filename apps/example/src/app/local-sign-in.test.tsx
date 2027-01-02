import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import LocalSignIn from "./local-sign-in"

const request = vi.hoisted(() => vi.fn())
vi.mock("../auth-client", () => ({ authClient: { $fetch: request } }))

test("local sign-in sends one request at a time, and allows a retry after it fails", async () => {
  const response = Promise.withResolvers()
  request.mockReset().mockReturnValue(response.promise)
  render(<LocalSignIn />)
  const button = screen.getByRole<HTMLButtonElement>("button", { name: "Sign in locally" })

  fireEvent.click(button)
  fireEvent.click(button)
  await waitFor(() => expect(button.ariaDisabled).toBe("true"))
  expect(request).toHaveBeenCalledTimes(1)

  response.resolve({ data: null, error: { message: "failed" } })
  expect((await screen.findByRole("alert")).textContent).toBe("failed")
  expect(button.ariaDisabled).toBe("false")

  const retry = Promise.withResolvers()
  request.mockReturnValue(retry.promise)
  fireEvent.click(button)
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
  retry.reject(new Error("offline"))
  expect((await screen.findByRole("alert")).textContent).toBe("Sign-in failed.")
})

test("the email field is locked while signing in, and keeps the typed email after a failure", async () => {
  const response = Promise.withResolvers()
  request.mockReset().mockReturnValue(response.promise)
  render(<LocalSignIn />)
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Email" })
  fireEvent.change(input, { target: { value: "typed@example.test" } })
  fireEvent.click(screen.getByRole("button", { name: "Sign in locally" }))
  await waitFor(() => expect(input.readOnly).toBe(true))
  expect(request).toHaveBeenCalledWith(
    "/sign-in/local",
    expect.objectContaining({ body: { email: "typed@example.test" } }),
  )
  response.resolve({ data: null, error: { message: "failed" } })
  await screen.findByRole("alert")
  expect(input.readOnly).toBe(false)
  expect(input.ariaInvalid).toBeNull()
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Email" }).value).toBe(
    "typed@example.test",
  )
})

test("an invalid email is refused before any request, and stays in the field", async () => {
  request.mockReset()
  render(<LocalSignIn />)
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Email" })
  fireEvent.change(input, { target: { value: "typed@localhost" } })
  fireEvent.click(screen.getByRole("button", { name: "Sign in locally" }))
  expect(request).not.toHaveBeenCalled()
  expect(screen.getByRole("alert").textContent).toContain("Invalid email")
  expect(input.ariaInvalid).toBe("true")
  expect(input.getAttribute("aria-describedby")).toBe(screen.getByRole("alert").id)
  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Email" }).value).toBe(
    "typed@localhost",
  )
})

afterEach(() => vi.unstubAllGlobals())

test.each([true, false])(
  "local sign-in only navigates when the provider does not redirect (redirect: %s)",
  async (redirect) => {
    const replace = vi.fn()
    vi.stubGlobal("location", { replace })
    request.mockReset().mockResolvedValue({ data: { redirect }, error: null })
    render(<LocalSignIn />)
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Sign in locally" })))
    expect(request).toHaveBeenCalledTimes(1)
    if (redirect) expect(replace).not.toHaveBeenCalled()
    else expect(replace).toHaveBeenCalledExactlyOnceWith("/app")
  },
)
