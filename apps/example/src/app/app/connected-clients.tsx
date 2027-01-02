"use client"
import { List } from "@apps/ui/components/list"
import { useRouter } from "next/navigation"
import { useRef, useState, useTransition } from "react"
import { authClient } from "../../auth-client"
import { AuthButton } from "../auth-button"

type Client = { clientId: string; name: string | null; approvedAt: Date }

// Clients pick their own names, so two can share one; only the ID tells them apart.
const labelOf = ({ clientId, name }: Client) => [name, clientId].filter(Boolean).join(" ")

export function ConnectedClients({ clients }: { clients: Client[] }) {
  const heading = useRef<HTMLHeadingElement>(null)
  const [disconnected, setDisconnected] = useState<string>()
  // Rows stay on the page until the refresh, so a second disconnect must know to skip them.
  const finishedRows = useRef(new WeakSet<Element>())

  function finish(client: Client, row: HTMLLIElement) {
    setDisconnected(labelOf(client))
    finishedRows.current.add(row)
    // The refresh removes this row, and focus with it.
    if (!row.contains(document.activeElement)) return
    let next = row.nextElementSibling
    while (next && finishedRows.current.has(next)) next = next.nextElementSibling
    if (next instanceof HTMLElement) next.focus()
    else heading.current?.focus()
  }

  return (
    <>
      <h2 ref={heading} id="connected-clients" tabIndex={-1}>
        Connected clients
      </h2>
      <output>{disconnected && `Disconnected ${disconnected}.`}</output>
      {clients.length === 0 ? (
        <p>No connected clients.</p>
      ) : (
        <>
          <p>Disconnecting a client ends its access right away, wherever it runs.</p>
          <List className="grid gap-4">
            {clients.map((client) => (
              <ConnectedClient
                key={client.clientId}
                client={client}
                onDisconnect={(row) => finish(client, row)}
              />
            ))}
          </List>
        </>
      )}
    </>
  )
}

type RowProps = { client: Client; onDisconnect: (row: HTMLLIElement) => void }

function ConnectedClient({ client, onDisconnect }: RowProps) {
  const { clientId, name, approvedAt } = client
  const row = useRef<HTMLLIElement>(null)
  const router = useRouter()
  const [refreshing, startTransition] = useTransition()
  return (
    <li ref={row} tabIndex={-1} className="grid justify-items-center gap-2">
      <span>
        <bdi>{name}</bdi> <code>{clientId}</code>, approved {approvedAt.toISOString().slice(0, 10)}.
      </span>
      <AuthButton
        aria-label={`Disconnect ${labelOf(client)}`}
        disabled={refreshing}
        request={() =>
          authClient.$fetch("/connections/disconnect", { method: "POST", body: { clientId } })
        }
        failure="Disconnect failed."
        onSuccess={() => {
          if (row.current) onDisconnect(row.current)
          startTransition(() => router.refresh())
        }}
      >
        Disconnect
      </AuthButton>
    </li>
  )
}
