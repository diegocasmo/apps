import { List } from "@apps/ui/components/list"

const calls = [
  { tool: "list_organizations", result: "Acme" },
  { tool: "update_organization", result: "Acme Labs" },
]

export function Preview() {
  return (
    <figure className="grid w-full gap-4">
      <div className="grid gap-6 rounded-2xl bg-muted p-6 sm:p-8">
        <p className="justify-self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-primary-foreground">
          Rename my organization to Acme Labs.
        </p>
        <List className="grid gap-5">
          {calls.map(({ tool, result }) => (
            <li key={tool} className="grid gap-1">
              <code className="p-0 text-sm">{tool}</code>
              <span className="text-2xl font-semibold tracking-tight">{result}</span>
            </li>
          ))}
        </List>
      </div>
      <figcaption className="text-sm text-muted-foreground">
        A request to an MCP client, the two tools it calls and the name each one returns.
      </figcaption>
    </figure>
  )
}
