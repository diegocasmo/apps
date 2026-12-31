import axe from "axe-core"
import { chromium, type Page } from "playwright-core"
import { expect, onTestFinished, test } from "vitest"
import { startApp } from "../../../scripts/start-app"
import { getDb } from "./db"
import { env } from "./env"
import { signedIn } from "./oauth-test-client"
import { oauthClient, oauthConsent, organization } from "./schema"

const appHost = new URL(env.appOrigin).host

async function open() {
  // Its database and secret, so the session made here is valid there.
  // oxlint-disable-next-line node/no-process-env
  const server = await startApp(".", process.env)
  onTestFinished(server.stop)
  const browser = await chromium.launch({
    channel: "chrome",
    // The API accepts writes only from the app's own origin, whose port may be in use.
    args: [`--host-resolver-rules=MAP ${appHost} ${new URL(server.url).host}`],
  })
  onTestFinished(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    baseURL: env.appOrigin,
  })
  page.setDefaultTimeout(5000)
  return page
}

async function connectedClient(userId: string, clientId: string) {
  const id = crypto.randomUUID()
  const now = new Date()
  const db = getDb()
  await db.insert(oauthClient).values({ id, clientId, name: clientId, redirectUris: [] })
  await db
    .insert(oauthConsent)
    .values({ id, clientId, userId, scopes: [], createdAt: now, updatedAt: now })
}

async function expectAccessible(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow, `sideways scroll on ${page.url()}`).toBe(0)
  await page.evaluate(axe.source)
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme })
    const { violations } = await page.evaluate(() => window.axe.run())
    const found = violations.map(({ id, nodes }) => `${id}: ${nodes.map((n) => n.html).join()}`)
    expect(found, `${colorScheme} ${page.url()}`).toEqual([])
  }
}

async function tabTo(page: Page, ...names: string[]) {
  for (const name of names) {
    await page.keyboard.press("Tab")
    const focused = page.locator(":focus")
    expect(await focused.ariaSnapshot()).toContain(`"${name}`)
    expect(await focused.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe(
      "solid",
    )
  }
}

declare global {
  interface Window {
    axe: typeof axe
  }
}

test("the main journey works with only the keyboard on a narrow screen", async () => {
  const page = await open()
  await page.goto("/")
  await expectAccessible(page)
  await tabTo(page, "Sign in with Google")
  await page.route("**/api/auth/sign-in/social", (route) => route.fulfill({ status: 500 }))
  await page.keyboard.press("Enter")
  await page.getByText("Sign-in failed").waitFor()
  await tabTo(page, "Open app")

  const { userId, cookie } = await signedIn()
  await connectedClient(userId, "a")
  await connectedClient(userId, "b")
  const [name = "", value = ""] = cookie.split(/=(.*)/s)
  await page.context().addCookies([{ name, value, url: env.appOrigin }])
  await page.keyboard.press("Enter")
  await page.getByRole("textbox", { name: "Name" }).waitFor()
  await expectAccessible(page)

  await tabTo(page, "Sign out", "Name")
  await page.keyboard.press("ControlOrMeta+A")
  await page.keyboard.type("Acme Labs")
  await page.keyboard.press("Enter")
  await page.getByText("Saved.").waitFor()
  expect(await getDb().select({ name: organization.name }).from(organization)).toEqual([
    { name: "Acme Labs" },
  ])

  await tabTo(page, "Save", "Disconnect a")
  await page.keyboard.press("Enter")
  await page.getByText("Disconnected a a.").waitFor()
  await page.getByRole("button", { name: "Disconnect a" }).waitFor({ state: "detached" })
  expect(await page.locator(":focus").ariaSnapshot()).toContain("listitem")
  await tabTo(page, "Disconnect b")
  await page.keyboard.press("Enter")
  await page.getByText("No connected clients.").waitFor()
  expect(await page.locator(":focus").textContent()).toBe("Connected clients")
})
