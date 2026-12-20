import { verifyOAuthQueryParams } from "@better-auth/oauth-provider"
import { headers } from "next/headers"
import { getAuth } from "../../auth"
import { Approve } from "./approve"

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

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
  return (
    <main>
      <h1>Allow access?</h1>
      <p>
        <strong>{client.client_name}</strong> wants to use your account through the API, and will
        send its approval to <code>{redirect.host}</code>.
      </p>
      {redirect.hostname === "127.0.0.1" || redirect.hostname === "localhost" ? (
        <p>That address is a program on this computer. Allow it only if you just started it.</p>
      ) : null}
      <p>It stays connected after you sign out of this browser.</p>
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
