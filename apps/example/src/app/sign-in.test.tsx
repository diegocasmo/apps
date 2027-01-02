import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { SignOut } from "./app/sign-out"
import { SignIn } from "./sign-in"

const social = vi.hoisted(() => vi.fn())
const signOut = vi.hoisted(() => vi.fn())
vi.mock("../auth-client", () => ({ authClient: { signIn: { social }, signOut } }))

test("offers only sign-in when signed out", () => {
  render(<SignIn />)
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "Sign in with Google",
  ])
})

test("shows who is signed in and offers only sign-out", () => {
  render(<SignOut email="a@example.com" />)
  expect(screen.getByText(/Signed in as a@example.com/)).toBeTruthy()
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Sign out"])
})

test.each([
  { name: "Sign in with Google", control: <SignIn />, call: social },
  { name: "Sign out", control: <SignOut email="a@example.com" />, call: signOut },
])(
  "$name sends one request at a time, and allows a retry after it fails",
  async ({ name, control, call }) => {
    const response = Promise.withResolvers()
    call.mockReset().mockReturnValue(response.promise)
    render(control)
    const button = screen.getByRole<HTMLButtonElement>("button", { name })

    fireEvent.click(button)
    fireEvent.click(button)
    await waitFor(() => expect(button.ariaDisabled).toBe("true"))
    expect(call).toHaveBeenCalledTimes(1)

    await act(async () => response.resolve({ data: null, error: { message: "failed" } }))
    expect((await screen.findByRole("alert")).textContent).toContain("failed")
    expect(button.ariaDisabled).toBe("false")
  },
)

afterEach(() => vi.unstubAllGlobals())

test("a failed Google sign-in returns to /app with the pending approval", async () => {
  vi.stubGlobal("location", new URL("http://localhost/app?client_id=direct&sig=x"))
  social.mockReset().mockResolvedValue({ data: {}, error: null })
  render(<SignIn />)
  await act(async () => fireEvent.click(screen.getByRole("button")))
  expect(social).toHaveBeenCalledExactlyOnceWith({
    provider: "google",
    callbackURL: "/app",
    errorCallbackURL: "/app?client_id=direct&sig=x",
  })
})

test("the page is left only after sign-out succeeds", async () => {
  const replace = vi.fn()
  vi.stubGlobal("location", { replace })
  signOut.mockReset().mockResolvedValueOnce({ error: {} }).mockResolvedValueOnce({ error: null })
  render(<SignOut email="a@example.com" />)
  const button = screen.getByRole("button")
  fireEvent.click(button)
  expect((await screen.findByRole("alert")).textContent).toBe("Sign-out failed.")
  expect(replace).not.toHaveBeenCalled()
  fireEvent.click(button)
  await waitFor(() => expect(replace).toHaveBeenCalledExactlyOnceWith("/app"))
  expect(button.ariaDisabled).toBe("true")
})
