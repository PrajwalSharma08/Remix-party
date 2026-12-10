import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#06080d",
          color: "#00e5ff",
          fontSize: 72,
          fontWeight: 900,
          letterSpacing: "-0.04em",
        }}
      >
        RP
      </div>
    ),
    { ...size }
  );
}
