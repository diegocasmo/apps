import { headers } from "next/headers"
import { connectionsOf } from "@apps/auth"
import { getAuth } from "../auth"
import { getDb } from "../db"
import { Disconnect } from "./disconnect"
import { SignIn } from "./sign-in"

export default async function Home() {
  // Reading the request first makes the page dynamic, so the build never needs sign-in secrets.
  const requestHeaders = await headers()
  // A page can't set cookies, so renewing here would extend only the database row.
  const session = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableRefresh: true },
  })
  return (
    <main>
      <svg aria-hidden="true" width="64" height="64" viewBox="0 0 64 64">
        <path fill="#193cab" d="M2 43 32 28 62 43 32 58Z" />
        <path fill="#4267ed" d="M2 32 32 17 62 32 32 47Z" />
        <path fill="#86adff" d="M2 21 32 6 62 21 32 36Z" />
      </svg>
      <h1>Hello from Example</h1>
      <p>
        Edit <code>src/app/page.tsx</code> to get started.
      </p>
      <SignIn email={session?.user.email} />
      {session && <Connections userId={session.user.id} />}
    </main>
  )
}

async function Connections({ userId }: { userId: string }) {
  const items = await connectionsOf(getDb(), userId)
  if (items.length === 0) return <p>No connected clients.</p>
  return (
    <>
      <h2>Connected clients</h2>
      <p>Disconnecting a client ends its access right away, wherever it runs.</p>
      {/* oxlint-disable-next-line jsx-a11y/no-redundant-roles -- VoiceOver ignores a list without bullets unless it has the role */}
      <ul role="list" className="grid gap-4">
        {items.map(({ clientId, name, approvedAt }) => (
          <li key={clientId} className="grid justify-items-center gap-2">
            <span>
              {name ?? clientId}, approved {approvedAt.toISOString().slice(0, 10)}.
            </span>
            <Disconnect clientId={clientId} />
          </li>
        ))}
      </ul>
    </>
  )
}
