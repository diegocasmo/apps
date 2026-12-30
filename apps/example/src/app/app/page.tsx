import type { Metadata } from "next"
import { headers } from "next/headers"
import { connectionsOf } from "@apps/auth"
import { FormError } from "@apps/ui/components/form-error"
import { List } from "@apps/ui/components/list"
import { getAuth } from "../../auth"
import { getDb } from "../../db"
import { product } from "../../product"
import { Disconnect } from "../disconnect"
import { SignIn } from "../sign-in"
import { Organization } from "./organization"

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// Screen readers read the title on load, but skip an alert that is already on the page.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const robots = { index: false }
  return "error" in (await searchParams) ? { title: "Something went wrong", robots } : { robots }
}

export default async function App({ searchParams }: Props) {
  // Reading the request first makes the page dynamic, so the build never needs sign-in secrets.
  const requestHeaders = await headers()
  // A page can't set cookies, so renewing here would extend only the database row.
  const session = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableRefresh: true },
  })
  // Anyone can link here with an error of their choosing, so never show its text.
  const failed = "error" in (await searchParams)
  return (
    <main>
      <h1>{product.name}</h1>
      {failed && <FormError>Something went wrong. Try again.</FormError>}
      <SignIn email={session?.user.email} />
      {session && (
        <>
          <Organization key={session.user.id} />
          <h2 id="connected-clients">Connected clients</h2>
          <Connections userId={session.user.id} />
        </>
      )}
    </main>
  )
}

async function Connections({ userId }: { userId: string }) {
  const items = await connectionsOf(getDb(), userId)
  if (items.length === 0) return <p>No connected clients.</p>
  return (
    <>
      <p>Disconnecting a client ends its access right away, wherever it runs.</p>
      <List className="grid gap-4">
        {items.map(({ clientId, name, approvedAt }) => (
          <li key={clientId} className="grid justify-items-center gap-2">
            <span>
              {/* Clients pick their own names, so two can share one; only the ID tells them apart. */}
              <bdi>{name}</bdi> <code>{clientId}</code>, approved{" "}
              {approvedAt.toISOString().slice(0, 10)}.
            </span>
            <Disconnect clientId={clientId} />
          </li>
        ))}
      </List>
    </>
  )
}
