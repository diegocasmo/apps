import type { Metadata } from "next";
import type { ReactNode } from "react";
import { env } from "../env";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(env.appOrigin),
  title: "Example",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
