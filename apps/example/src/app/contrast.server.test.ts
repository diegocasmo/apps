import { readFileSync } from "node:fs"
import { expect, test } from "vitest"

const css = readFileSync(new URL("globals.css", import.meta.url), "utf8")

function luminances(token: string) {
  const colors = css.match(`--${token}: light-dark\\(#(.{6}), #(.{6})\\)`)
  if (!colors) throw new Error(`globals.css must set --${token} to light-dark(#rrggbb, #rrggbb)`)
  return colors.slice(1).map((hex) => {
    const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((start) => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  })
}

// WCAG 2.2 AA: 4.5 for text, 3 for control borders and focus outlines.
test.each([
  ["foreground", "background", 4.5],
  ["foreground", "muted", 4.5],
  ["muted-foreground", "background", 4.5],
  ["muted-foreground", "muted", 4.5],
  ["primary", "muted", 4.5],
  ["primary-foreground", "primary", 4.5],
  ["destructive", "background", 4.5],
  ["input", "background", 3],
  ["ring", "background", 3],
])("--%s on --%s has enough contrast in light and dark", (front, back, minimum) => {
  const [frontLight = 0, frontDark = 0] = luminances(front)
  const [backLight = 0, backDark = 0] = luminances(back)
  const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  expect(ratio(frontLight, backLight)).toBeGreaterThanOrEqual(minimum)
  expect(ratio(frontDark, backDark)).toBeGreaterThanOrEqual(minimum)
})
