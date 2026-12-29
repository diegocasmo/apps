import { act, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { SignIn } from "./sign-in"

const social = vi.hoisted(() => vi.fn())
const signOut = vi.hoisted(() => vi.fn())
vi.mock("../auth-client", () => ({ authClient: { signIn: { social }, signOut } }))

test("offers only sign-in when signed out", () => {
  render(<SignIn email={undefined} />)
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual([
    "Sign in with Google",
  ])
})

test("shows who is signed in and offers only sign-out", () => {
  render(<SignIn email="a@example.com" />)
  expect(screen.getByText(/Signed in as a@example.com/)).toBeTruthy()
  expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Sign out"])
})

test.each([
  ["Sign in with Google", undefined, social],
  ["Sign out", "a@example.com", signOut],
])(
  "%s sends one request at a time, and allows a retry after it fails",
  async (name, email, call) => {
    const response = Promise.withResolvers()
    call.mockReset().mockReturnValue(response.promise)
    render(<SignIn email={email} />)
    const button = screen.getByRole<HTMLButtonElement>("button", { name })

    fireEvent.click(button)
    expect(button.ariaDisabled).toBe("true")
    fireEvent.click(button)
    expect(call).toHaveBeenCalledTimes(1)

    await act(async () => response.resolve({ data: null, error: { message: "failed" } }))
    expect(screen.getByRole("alert").textContent).toContain("failed")
    expect(button.ariaDisabled).toBe("false")
  },
)

afterEach(() => vi.unstubAllGlobals())

test("a failed Google sign-in returns to /app with the pending approval", async () => {
  vi.stubGlobal("location", new URL("http://localhost/app?client_id=direct&sig=x"))
  social.mockReset().mockResolvedValue({ data: {}, error: null })
  render(<SignIn email={undefined} />)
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
  render(<SignIn email="a@example.com" />)
  await act(async () => fireEvent.click(screen.getByRole("button")))
  expect(screen.getByRole("alert").textContent).toBe("Sign-out failed.")
  expect(replace).not.toHaveBeenCalled()
  await act(async () => fireEvent.click(screen.getByRole("button")))
  expect(replace).toHaveBeenCalledExactlyOnceWith("/app")
})
