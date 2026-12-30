import { ImageResponse } from "next/og"
import { product, shareImage } from "../../product"
import { Logo } from "../logo"

export const dynamic = "force-static"

export const GET = () =>
  new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 40,
        width: "100%",
        height: "100%",
        padding: 80,
        background: "#f8f9fc",
        color: "#131b32",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 24, fontSize: 48 }}>
        <Logo size={96} />
        {product.name}
      </div>
      <div style={{ fontSize: 80, lineHeight: 1.1, letterSpacing: "-0.04em" }}>
        {product.headline}
      </div>
    </div>,
    { width: shareImage.width, height: shareImage.height },
  )
