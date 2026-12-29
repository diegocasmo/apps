import { openapiPath } from "./http"

// Follows https://llmstxt.org.
export function llmsTxt(title: string, appOrigin: string) {
  const mcp = `${appOrigin}/mcp`
  // Claude Code refuses a server name with spaces or punctuation.
  const name = title.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")
  const text = `# ${title}

> Use ${title} over its HTTP API or through MCP. Both need the owner to sign in and approve access in a browser.

To connect an MCP client, add ${mcp}, then approve it in the browser:

\`\`\`sh
claude mcp add --transport http ${name} ${mcp} && claude mcp login ${name}
codex mcp add ${name} --url ${mcp} && codex mcp login ${name}
\`\`\`

## API

- [OpenAPI description](${appOrigin}${openapiPath}): Every operation. Its \`info.description\` has the steps to sign in from a terminal, call the API and renew access.
- [API reference](${appOrigin}/docs): The same description as a web page for people. It needs JavaScript.
`
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } })
}
