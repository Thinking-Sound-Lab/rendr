import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { SHORTS } from "../components/renders.ts";
import { markFile } from "../components/mark-svg.ts";

export const alt = `3D Shorts made with Rendr. Stills from ${SHORTS[0].title} and ${SHORTS[1].title}.`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const root = process.cwd();
  const [poster, second, font] = await Promise.all([
    readFile(join(root, "public", SHORTS[0].poster)),
    readFile(join(root, "public", SHORTS[1].poster)),
    // The image renderer reads WOFF, not WOFF2.
    readFile(join(root, "node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff")),
  ]);
  const ink = "#0b0b0b";
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: ink, fontFamily: "Bebas Neue" }}>
        {[poster, second].map((image, index) => (
          <img key={index} src={`data:image/jpeg;base64,${image.toString("base64")}`} width={350} height={622}
            style={{ position: "absolute", right: index * 354, top: 4, objectFit: "cover" }} />
        ))}
        <div
          style={{
            position: "absolute",
            left: 48,
            bottom: 48,
            display: "flex",
            flexDirection: "column",
            padding: "26px 34px 22px",
            background: "#ffffff",
            border: `5px solid ${ink}`,
            boxShadow: `8px 8px 0 ${ink}`,
            color: ink,
          }}
        >
          <div style={{ display: "flex", fontSize: 92, lineHeight: 0.9 }}>RUN A FACELESS</div>
          <div style={{ display: "flex", fontSize: 92, lineHeight: 0.9 }}>YOUTUBE CHANNEL</div>
          <div style={{ display: "flex", fontSize: 92, lineHeight: 0.9 }}>IN 3D</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 18, fontSize: 36, lineHeight: 1, color: "#3a3833" }}>
            <img src={`data:image/svg+xml;base64,${Buffer.from(markFile({ size: 56 })).toString("base64")}`} width={56} height={56} style={{ marginRight: 14 }} />
            WITH CLAUDE OR CODEX
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Bebas Neue", data: font, weight: 400, style: "normal" }] },
  );
}
