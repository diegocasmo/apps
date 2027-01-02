import { act, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { expect, test, vi } from "vitest"
import { SignOut } from "./sign-out"
import { ConnectedClients } from "./connected-clients"

const signOut = vi.hoisted(() => vi.fn())
const request = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
vi.mock("../../auth-client", () => ({ authClient: { $fetch: request, signOut } }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }))

const client = (clientId: string) => ({ clientId, name: "Terminal", approvedAt: new Date(0) })
const buttonFor = (clientId: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name: `Disconnect Terminal ${clientId}` })

test("disconnect sends one request at a time, then refreshes the page", async () => {
  const response = Promise.withResolvers()
  request.mockReturnValue(response.promise)
  render(<ConnectedClients clients={[client("a")]} />)
  const button = buttonFor("a")
  fireEvent.click(button)
  fireEvent.click(button)
  await waitFor(() => expect(button.ariaDisabled).toBe("true"))
  expect(request.mock.calls).toEqual([
    ["/connections/disconnect", { method: "POST", body: { clientId: "a" } }],
  ])

  await act(async () => response.resolve({ data: {}, error: null }))
  expect(refresh).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(button.ariaDisabled).toBe("false"))
})

test("overlapping disconnects never move focus from another client or to a disconnected one", async () => {
  const b = Promise.withResolvers()
  const a = Promise.withResolvers()
  request.mockReset().mockReturnValueOnce(b.promise).mockReturnValueOnce(a.promise)
  render(<ConnectedClients clients={["a", "b", "c"].map(client)} />)
  fireEvent.click(buttonFor("b"))
  buttonFor("a").focus()
  fireEvent.click(buttonFor("a"))
  await act(async () => b.resolve({ data: {}, error: null }))
  expect(document.activeElement).toBe(buttonFor("a"))
  await act(async () => a.resolve({ data: {}, error: null }))
  expect(document.activeElement).toBe(screen.getAllByRole("listitem")[2])
})

test("a failed disconnect says so and can be retried", async () => {
  const retry = Promise.withResolvers()
  request
    .mockReset()
    .mockResolvedValueOnce({ error: { message: "failed" } })
    .mockReturnValueOnce(retry.promise)
  refresh.mockReset()
  render(<ConnectedClients clients={[client("a")]} />)
  fireEvent.click(buttonFor("a"))
  expect((await screen.findByRole("alert")).textContent).toContain("failed")
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(buttonFor("a"))
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
  await act(async () => retry.resolve({ error: null }))
  expect(refresh).toHaveBeenCalledTimes(1)
})

test("a slow disconnect does not delay a sign-out error or retry", async () => {
  const slow = Promise.withResolvers()
  request.mockReset().mockReturnValue(slow.promise)
  signOut
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ error: { message: "Try later." } })
  render(
    <>
      <SignOut email="a@example.com" />
      <ConnectedClients clients={[client("a")]} />
    </>,
  )
  fireEvent.click(buttonFor("a"))
  await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
  const button = screen.getByRole("button", { name: "Sign out" })
  fireEvent.click(button)
  expect((await screen.findByRole("alert")).textContent).toBe("Sign-out failed.")
  fireEvent.click(button)
  await screen.findByText("Try later.")
  expect(buttonFor("a").ariaDisabled).toBe("true")
  await act(async () => slow.resolve({ error: null }))
})
