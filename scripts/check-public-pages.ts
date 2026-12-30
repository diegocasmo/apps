import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { once } from "node:events"
import { globSync, readFileSync } from "node:fs"
import { dirname } from "node:path"
import { createInterface } from "node:readline"
import { parseEnv } from "node:util"
import { z } from "zod"
import { origin as originSchema, read } from "../packages/env/src/index.ts"

for (const app of globSync("apps/*/package.json").map((path) => dirname(path))) {
  const settings = parseEnv(readFileSync(`${app}/.env.example`, "utf8"))
  const origin = read("APP_ORIGIN", settings.APP_ORIGIN, originSchema)
  // These win over .env.local, so the check can't reach a developer's database.
  const env = Object.fromEntries(
    Object.entries(settings).map(([key, value = ""]) => [
      key,
      value.startsWith("postgres")
        ? "postgresql://nobody@127.0.0.1:1/none"
        : value || randomBytes(32).toString("hex"),
    ]),
  )
  const server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "0"],
    {
      cwd: app,
      env: { ...env, NEXT_TELEMETRY_DISABLED: "1" },
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 60_000,
      killSignal: "SIGKILL",
    },
  )
  const exited = once(server, "exit")
  let log = ""
  server.stderr.on("data", (chunk) => (log += chunk))
  const problems: string[] = []
  try {
    let local: string | undefined
    for await (const line of createInterface({ input: server.stdout })) {
      log += `${line}\n`
      local ??= /Local:\s+(http:\S+)/.exec(line)?.[1]
      if (line.includes("Ready")) break
    }
    if (!local) throw new Error("the server didn't start")
    problems.push(...(await check(app, origin, local)))
  } catch (error) {
    problems.push(`${String(error)}\n${log}`)
  } finally {
    server.kill()
    await exited
  }
  if (problems.length > 0) {
    console.error(problems.map((problem) => `${app}: ${problem}`).join("\n"))
    process.exitCode = 1
  }
}

async function check(app: string, origin: string, local: string) {
  const problems: string[] = []
  const get = async (path: string) => {
    const response = await fetch(new URL(path, local), {
      // Next streams slow metadata into the body, except for clients like this one.
      headers: { "User-Agent": "Twitterbot" },
      redirect: "manual",
    })
    const type = response.headers.get("Content-Type") ?? ""
    return { ok: response.ok, status: response.status, type, body: await response.text() }
  }
  const { product } = await import(`../${app}/src/product.ts`)

  const robots = await get("/robots.txt")
  if (!robots.body.split("\n").includes(`Sitemap: ${origin}/sitemap.xml`))
    problems.push(`/robots.txt must link ${origin}/sitemap.xml`)
  if (/^Disallow: *\S/im.test(robots.body))
    problems.push("/robots.txt must block nothing: a crawler can't see noindex on a blocked page")

  const sitemap = await get("/sitemap.xml")
  const listed = Array.from(sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g), ([, url = ""]) => url)
  for (const url of [`${origin}/`, `${origin}/docs`])
    if (!listed.includes(url)) problems.push(`/sitemap.xml must list ${url}`)

  for (const url of listed) {
    if (new URL(url).origin !== origin) {
      problems.push(`/sitemap.xml lists ${url}, which isn't on ${origin}`)
      continue
    }
    const path = new URL(url).pathname
    const page = await get(path)
    const tags = readHead(page.body)
    if (!page.ok || !page.type.startsWith("text/html") || isNoindex(tags))
      problems.push(`${path} is in the sitemap, so it must return 200 HTML without noindex`)
    for (const name of ["description", "og:description", "og:type", "twitter:card"])
      if (!tags.get(name)) problems.push(`${path} has no ${name}`)
    for (const name of ["title", "og:title", "og:image:alt"])
      if (!tags.get(name)?.includes(product.name))
        problems.push(`${path} must have ${product.name} in its ${name}, not ${tags.get(name)}`)
    for (const name of ["canonical", "og:url"])
      if (URL.parse(tags.get(name) ?? "")?.href !== url)
        problems.push(`${path} must have ${url} as its ${name}, not ${tags.get(name)}`)
    const image = tags.get("og:image") ?? ""
    const served = image.startsWith(`${origin}/`) ? await get(new URL(image).pathname) : undefined
    if (!served?.ok || !served.type.startsWith("image/"))
      problems.push(`${path} must have an image on ${origin} as its og:image, not ${image}`)
  }

  const readManifest = (name: string) => JSON.parse(readFileSync(`${app}/.next/${name}`, "utf8"))
  const routes = z
    .record(z.string(), z.string())
    .parse(readManifest("app-path-routes-manifest.json"))
  // Only this one has the real paths of a page such as /blog/[slug].
  const prerendered = z
    .object({ routes: z.record(z.string(), z.unknown()) })
    .parse(readManifest("prerender-manifest.json"))
  for (const path of new Set([...Object.values(routes), ...Object.keys(prerendered.routes)])) {
    if (path.startsWith("/_") || listed.includes(`${origin}${path}`)) continue
    const page = await get(path)
    if (page.status >= 500) problems.push(`${path} returned ${page.status}`)
    if (page.ok && page.type.startsWith("text/html") && !isNoindex(readHead(page.body)))
      problems.push(`${path} must be in src/app/sitemap.ts or have noindex`)
  }
  return problems
}

function readHead(html: string) {
  const head = html.slice(0, html.indexOf("</head>"))
  const tags = new Map([["title", decode(/<title>([^<]*)/.exec(head)?.[1])]])
  for (const [tag] of head.matchAll(/<(?:meta|link) [^>]*>/g)) {
    const attribute = (name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1]
    const key = attribute("name") ?? attribute("property") ?? attribute("rel")
    if (key) tags.set(key, decode(attribute("content") ?? attribute("href")))
  }
  return tags
}

function isNoindex(tags: Map<string, string>) {
  return tags.get("robots")?.includes("noindex") ?? false
}

function decode(text = "") {
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll(/&#(?:39|x27);/g, "'")
    .replaceAll("&amp;", "&")
}
