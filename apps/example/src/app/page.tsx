import type { Metadata } from "next"
import { product, shareImage } from "../product"
import { Logo } from "./logo"
import { Preview } from "./preview"
import { SignIn } from "./sign-in"

export const metadata: Metadata = {
  title: `${product.name}: ${product.headline}`,
  description: product.description,
  alternates: { canonical: "/" },
  openGraph: { type: "website", url: "/", images: shareImage },
}

export default function Home() {
  return (
    <main className="gap-12 py-12 text-left lg:grid-cols-[minmax(0,32rem)_minmax(0,28rem)] lg:items-center lg:gap-20">
      <div className="grid justify-items-start gap-5">
        <Logo size={48} />
        <h1 className="m-0 text-5xl tracking-tighter text-balance sm:text-6xl">
          {product.headline}
        </h1>
        <p className="text-lg">
          {product.name} is a small working product. {product.description}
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
        <p>
          Calling it from code? Read the{" "}
          {/* A Link can't open /docs, which is a route handler and not a page. */}
          {/* oxlint-disable-next-line nextjs/no-html-link-for-pages */}
          <a href="/docs" className="text-primary underline underline-offset-4">
            API reference
          </a>
          .
        </p>
      </div>
      <Preview />
    </main>
  )
}
