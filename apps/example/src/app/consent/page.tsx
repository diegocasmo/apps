import { verifyOAuthQueryParams } from "@better-auth/oauth-provider"
import type { Metadata } from "next"
import { headers } from "next/headers"
import { getAuth } from "../../auth"
import { Approve } from "./approve"

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

export const metadata: Metadata = { robots: { index: false } }

export default async function Consent({ searchParams }: Props) {
  const requestHeaders = await headers()
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(await searchParams))
    for (const item of [value ?? []].flat()) query.append(key, item)
  const auth = getAuth()
  // The provider signed this query; anyone can link here with values of their choosing.
  const clientId = query.get("client_id")
  const redirectUri = query.get("redirect_uri")
  if (
    !clientId ||
    !redirectUri ||
    !(await verifyOAuthQueryParams(query.toString(), (await auth.$context).secret))
  )
    return (
      <Problem text="This approval link is invalid or has expired. Start again from the app." />
    )
  const client = await auth.api
    .getOAuthClientPublic({
      query: { client_id: clientId },
      headers: requestHeaders,
    })
    .catch(() => null)
  if (!client) return <Problem text="Sign in, then start again from the app." />
  const redirect = new URL(redirectUri)
  // An MCP client's ID is the address of its metadata, so its host is the part it can't make up.
  const clientHost = URL.canParse(clientId) ? new URL(clientId).host : undefined
  return (
    <main>
      <h1>Allow access?</h1>
      <p>
        {/* The client picks its name, and right-to-left text in it would reverse what follows. */}
        <strong>
          <bdi>{client.client_name}</bdi>
        </strong>
        {clientHost && (
          <>
            {" "}
            from <code>{clientHost}</code>
          </>
        )}{" "}
        wants to use your account through {clientHost ? "MCP" : "the API"}, and will send its
        approval to <code>{redirect.host}</code>.
      </p>
      {["127.0.0.1", "[::1]", "localhost"].includes(redirect.hostname) ? (
        <p>That address is a program on this computer. Allow it only if you just started it.</p>
      ) : null}
      <p>
        You can disconnect it at any time under{" "}
        {/* A Link would keep /app in memory, and Forward would show it after someone else signed in. */}
        {/* oxlint-disable-next-line nextjs/no-html-link-for-pages */}
        <a href="/app#connected-clients" className="underline underline-offset-4">
          Connected clients
        </a>
        .
      </p>
      <Approve />
    </main>
  )
}

function Problem({ text }: { text: string }) {
  return (
    <main>
      <p>{text}</p>
    </main>
  )
}
