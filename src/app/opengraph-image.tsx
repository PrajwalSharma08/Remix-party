import { ImageResponse } from "next/og";
import { BRAND } from "@/config/brand";

export const dynamic = "force-static";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#070707",
          color: "#ffffff",
          padding: "72px 84px",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 40,
            fontWeight: 800,
            color: "#c8ff00",
            letterSpacing: "0.04em",
          }}
        >
          {BRAND.name}
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 108,
              fontWeight: 900,
              lineHeight: 0.92,
              textTransform: "uppercase",
            }}
          >
            WHAT ARE WE PLAYING?
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 34,
              color: "rgba(255,255,255,0.68)",
            }}
          >
            {BRAND.tagline}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 24,
            color: "rgba(255,255,255,0.45)",
          }}
        >
          Made by {BRAND.creatorName} · {BRAND.creatorHandle}
        </div>
      </div>
    ),
    { ...size }
  );
}
