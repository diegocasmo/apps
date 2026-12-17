import { greeting } from "@apps/example-lib";
import { headers } from "next/headers";
import { getAuth } from "../auth";
import { SignIn } from "./sign-in";

export default async function Home() {
  // Reading the request first makes the page dynamic, so the build never needs sign-in secrets.
  const requestHeaders = await headers();
  // A page can't set cookies, so renewing here would extend only the database row.
  const session = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableRefresh: true },
  });
  return (
    <main>
      <svg aria-hidden="true" width="64" height="64" viewBox="0 0 64 64">
        <path fill="#193cab" d="M2 43 32 28 62 43 32 58Z" />
        <path fill="#4267ed" d="M2 32 32 17 62 32 32 47Z" />
        <path fill="#86adff" d="M2 21 32 6 62 21 32 36Z" />
      </svg>
      <h1>{greeting("Example")}</h1>
      <p>
        Edit <code>src/app/page.tsx</code> to get started.
      </p>
      <SignIn email={session?.user.email} />
    </main>
  );
}
