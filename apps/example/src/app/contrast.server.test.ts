import { readFileSync } from "node:fs"
import { expect, test } from "vitest"

const css = readFileSync(new URL("globals.css", import.meta.url), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
)

function luminances(token: string) {
  const colors = css.match(
    new RegExp(`--${token}: light-dark\\(#([0-9a-f]{6}), #([0-9a-f]{6})\\);`),
  )
  if (!colors || css.split(`--${token}:`).length !== 2)
    throw new Error(`globals.css must set --${token} once, to light-dark(#rrggbb, #rrggbb)`)
  return colors.slice(1).map((hex) => {
    const [red = 0, green = 0, blue = 0] = [0, 2, 4].map((start) => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  })
}

test("the colors follow the device's light or dark setting", () => {
  expect(css).toContain("color-scheme: light dark;")
})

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
  const backs = luminances(back)
  const ratios = luminances(front).map((luminance, mode) => {
    const [dark = 0, light = 0] = [luminance, backs[mode] ?? 0].toSorted((a, b) => a - b)
    return (light + 0.05) / (dark + 0.05)
  })
  expect(Math.min(...ratios)).toBeGreaterThanOrEqual(minimum)
})
