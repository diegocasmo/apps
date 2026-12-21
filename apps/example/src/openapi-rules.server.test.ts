import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { assert, expect, test } from "vitest"

const root = resolve(import.meta.dirname, "../../..")
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null
const read = (): unknown =>
  JSON.parse(readFileSync(resolve(import.meta.dirname, "../openapi.json"), "utf8"))
type Document = unknown
const at = (value: unknown, ...keys: string[]) => {
  const node = keys.reduce((parent, key) => {
    assert(isRecord(parent), key)
    return parent[key]
  }, value)
  assert(isRecord(node), keys.join("."))
  return node
}

const name = (d: Document) =>
  at(d, "components", "schemas", "OrganizationUpdate", "properties", "name")
const put = (d: Document) => at(d, "paths", "/organizations/{id}", "put")
const list = (d: Document) => at(d, "paths", "/organizations", "get")

// Each change edits a copy of the committed document. README "HTTP API" says which may ship in v1.
const changes: [string, "allowed" | "blocked", (d: Document) => void, ((d: Document) => void)?][] =
  [
    [
      "add an optional request field",
      "allowed",
      (d) => {
        at(d, "components", "schemas", "OrganizationUpdate", "properties").alias = {
          type: "string",
        }
      },
    ],
    [
      "add a response field",
      "allowed",
      (d) => {
        at(d, "components", "schemas", "Organization", "properties").slug = { type: "string" }
      },
    ],
    [
      "add an operation",
      "allowed",
      (d) => {
        at(d, "paths")["/organizations/{id}/members"] = { get: list(d) }
      },
    ],
    [
      "add an error status",
      "allowed",
      (d) => {
        at(list(d), "responses")["429"] = at(list(d), "responses")["401"]
      },
    ],
    [
      "edit a summary",
      "allowed",
      (d) => {
        list(d).summary = "List your organizations"
      },
    ],
    [
      "remove an operation",
      "blocked",
      (d) => {
        delete at(d, "paths", "/organizations/{id}").put
      },
    ],
    [
      "remove an operation after deprecating it",
      "blocked",
      (d) => {
        delete at(d, "paths", "/organizations/{id}").put
      },
      (d) => {
        put(d).deprecated = true
      },
    ],
    [
      "remove an optional response field",
      "blocked",
      (d) => {
        delete at(d, "components", "schemas", "OrganizationList", "properties").next
      },
    ],
    [
      "make a request field optional",
      "blocked",
      (d) => {
        at(d, "components", "schemas", "OrganizationUpdate").required = []
      },
    ],
    [
      "remove a request field's limit",
      "blocked",
      (d) => {
        delete name(d).maxLength
      },
    ],
    [
      "add a success status",
      "blocked",
      (d) => {
        at(put(d), "responses")["201"] = at(put(d), "responses")["200"]
      },
    ],
    [
      "remove an error status",
      "blocked",
      (d) => {
        delete at(put(d), "responses")["404"]
      },
    ],
    [
      "allow anonymous access",
      "blocked",
      (d) => {
        list(d).security = [{}]
      },
    ],
  ]

test.each(changes)("oasdiff with the repo's rules: %s is %s", (_, expected, change, before) => {
  const dir = mkdtempSync(join(tmpdir(), "openapi-rules-"))
  const [base, revision] = [read(), read()]
  before?.(base)
  before?.(revision)
  change(revision)
  writeFileSync(join(dir, "base.json"), JSON.stringify(base))
  writeFileSync(join(dir, "revision.json"), JSON.stringify(revision))
  let outcome = "allowed"
  try {
    execFileSync("oasdiff", ["breaking", join(dir, "base.json"), join(dir, "revision.json")], {
      cwd: root,
      stdio: "ignore",
    })
  } catch {
    outcome = "blocked"
  }
  expect(outcome).toBe(expected)
})
