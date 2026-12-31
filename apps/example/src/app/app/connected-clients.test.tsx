import { act, fireEvent, render, screen } from "@testing-library/react"
import { expect, test, vi } from "vitest"
import { ConnectedClients } from "./connected-clients"

const request = vi.hoisted(() => vi.fn())
const refresh = vi.hoisted(() => vi.fn())
vi.mock("../../auth-client", () => ({ authClient: { $fetch: request } }))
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
  expect(button.ariaDisabled).toBe("true")
  fireEvent.click(button)
  expect(request.mock.calls).toEqual([
    ["/connections/disconnect", { method: "POST", body: { clientId: "a" } }],
  ])

  await act(async () => response.resolve({ data: {}, error: null }))
  expect(refresh).toHaveBeenCalledTimes(1)
  expect(button.ariaDisabled).toBe("false")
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
  request.mockReset().mockResolvedValue({ data: null, error: { message: "failed" } })
  refresh.mockReset()
  render(<ConnectedClients clients={[client("a")]} />)
  await act(async () => fireEvent.click(buttonFor("a")))
  expect(screen.getByRole("alert").textContent).toContain("failed")
  expect(refresh).not.toHaveBeenCalled()
  expect(buttonFor("a").ariaDisabled).toBe("false")
})
