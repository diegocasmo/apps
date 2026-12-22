import { act, fireEvent, render, screen } from "@testing-library/react"
import { expect, test, vi } from "vitest"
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
