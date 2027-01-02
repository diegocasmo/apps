import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import {
  isImportDeclaration,
  isNamedImports,
  isStringLiteral,
  isTypeOnlyImportDeclaration,
} from "typescript/ast"
import { API } from "typescript/sync"

// Oxlint accepts a disable directive even when the explanation is missing.
const files = execFileSync(
  "git",
  ["ls-files", "-coz", "--exclude-standard", "*.ts", "*.tsx", "*.mts", "*.cts"],
  { encoding: "utf8" },
)
using api = new API()
for (const path of files.split("\0").filter(Boolean)) {
  if (!existsSync(path)) continue
  const text = readFileSync(path, "utf8")
  if (!text.includes("useActionState")) continue
  using file = api.createSourceFile(path, text)
  for (const node of file.sourceFile.statements) {
    if (!isImportDeclaration(node) || isTypeOnlyImportDeclaration(node)) continue
    if (!isStringLiteral(node.moduleSpecifier) || node.moduleSpecifier.text !== "react") continue
    const imports = node.importClause?.namedBindings
    if (!imports || !isNamedImports(imports)) continue
    for (const specifier of imports.elements) {
      if (
        specifier.isTypeOnly ||
        (specifier.propertyName ?? specifier.name).text !== "useActionState"
      )
        continue
      const before = text.slice(0, specifier.getStart()).split(/\r?\n/)
      if (/^\s*\/\/ oxlint-disable-next-line no-restricted-imports -- \S/.test(before.at(-2) ?? ""))
        continue
      console.error(
        `${path}:${before.length}: Use useMutation or explain why useActionState is safe after -- on the disable line.`,
      )
      process.exitCode = 1
    }
  }
}
