import { ImageResponse } from "next/og";

export const dynamic = "force-static";
export const size = { width: 192, height: 192 };
export const contentType = "image/png";

export default function Icon() {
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
          fontSize: 78,
          fontWeight: 900,
          letterSpacing: "-0.04em",
          border: "10px solid #00e5ff",
          borderRadius: 42,
        }}
      >
        RP
      </div>
    ),
    { ...size }
  );
}
