export default function Home() {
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
      {/* A link would keep /app in memory, and Forward would show it after someone else signed in. */}
      {/* oxlint-disable-next-line nextjs/no-html-link-for-pages */}
      <a href="/app">Open app</a>
    </main>
  )
}
