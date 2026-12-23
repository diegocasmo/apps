import { expect, test, vi } from "vitest"
import { showApiError } from "./form"

type Values = { name: string; address: { city: string } }

const shown = (...pointers: string[]) => {
  const setError = vi.fn()
  const errors = pointers.map((pointer, index) => ({ detail: `Error ${index}.`, pointer }))
  showApiError<Values>(setError, ["name", "address.city"], { detail: "Refused.", errors })
  return setError.mock.calls
}

test("each API error shows under its field, and the first field gets focus", () => {
  expect(shown("#/address/city", "#/name", "#/name")).toEqual([
    ["name", { message: "Error 1. Error 2." }, { shouldFocus: true }],
    ["address.city", { message: "Error 0." }, { shouldFocus: false }],
  ])
})

test("an API error without a field on the form shows for the whole form", () => {
  const whole = ["root.api", { message: "Refused." }]
  expect(shown()).toEqual([whole])
  expect(shown("#/address")).toEqual([whole])
  expect(shown("#/name", "#/id")).toEqual([
    ["name", { message: "Error 0." }, { shouldFocus: true }],
    whole,
  ])
})
