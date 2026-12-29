import { Preview } from "./preview"
import { SignIn } from "./sign-in"

export default function Home() {
  return (
    <main className="gap-12 py-12 text-left lg:grid-cols-[minmax(0,32rem)_minmax(0,28rem)] lg:items-center lg:gap-20">
      <div className="grid justify-items-start gap-5">
        <svg aria-hidden="true" width="48" height="48" viewBox="0 0 64 64">
          <path fill="#193cab" d="M2 43 32 28 62 43 32 58Z" />
          <path fill="#4267ed" d="M2 32 32 17 62 32 32 47Z" />
          <path fill="#86adff" d="M2 21 32 6 62 21 32 36Z" />
        </svg>
        <h1 className="m-0 text-5xl tracking-tighter text-balance sm:text-6xl">
          Let your AI agent rename your organization
        </h1>
        <p className="text-lg">
          Example is a small working product. Sign in and you get an organization. Change its name
          in the browser, over the HTTP API or from an MCP client such as Claude Code.
        </p>
        <SignIn email={undefined} />
        <p>
          Your first sign-in creates your account. Already have one?{" "}
          {/* A link would keep /app in memory, and Forward would show it after someone else signed in. */}
          {/* oxlint-disable-next-line nextjs/no-html-link-for-pages */}
          <a href="/app" className="text-primary underline underline-offset-4">
            Open app
          </a>
        </p>
      </div>
      <Preview />
    </main>
  )
}
