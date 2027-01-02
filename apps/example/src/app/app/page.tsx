import type { Metadata } from "next"
import { headers } from "next/headers"
import { Fragment } from "react"
import { connectionsOf } from "@apps/auth"
import { FormError } from "@apps/ui/components/form-error"
import { getAuth } from "../../auth"
import { getDb } from "../../db"
import { product } from "../../product"
import { SignIn } from "../sign-in"
import { ConnectedClients } from "./connected-clients"
import { Organization } from "./organization"
import { SignOut } from "./sign-out"

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// Anyone can link here with an error of their choosing, so never show its text.
function failureIn({ error }: Awaited<Props["searchParams"]>) {
  if (error === undefined) return undefined
  return error === "session_ended"
    ? { title: "Your session ended", text: "Nothing was saved. Sign in and try again." }
    : { title: "Something went wrong", text: "Try again." }
}

// Screen readers read the title on load, but skip an alert that is already on the page.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const title = failureIn(await searchParams)?.title
  return { robots: { index: false }, ...(title && { title }) }
}

export default async function App({ searchParams }: Props) {
  // Reading the request first makes the page dynamic, so the build never needs sign-in secrets.
  const requestHeaders = await headers()
  // A page can't set cookies, so renewing here would extend only the database row.
  const session = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableRefresh: true },
  })
  const failure = failureIn(await searchParams)
  return (
    <main>
      <h1>{product.name}</h1>
      {failure && (
        <FormError>
          {failure.title}. {failure.text}
        </FormError>
      )}
      {session ? (
        <Fragment key={session.user.id}>
          <SignOut email={session.user.email} />
          <Organization />
          <ConnectedClients clients={await connectionsOf(getDb(), session.user.id)} />
        </Fragment>
      ) : (
        <SignIn />
      )}
    </main>
  )
}
