import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { CHEAPEST } from "../components/facts";
import { markFile } from "../components/mark-svg";

/*
 * The picture a link to rendr shows when it's shared: the hero render with the headline in a comic caption box, made
 * when the site is built so its price stays the catalog's.
 */

export const alt = "A Japanese train station at golden hour, rendered in Blender on rendr, with the words: Blender on cloud GPUs, run by your agent.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const root = process.cwd();
  const [poster, font] = await Promise.all([
    readFile(join(root, "public/renders/train-poster.jpg")),
    // The image renderer reads WOFF, not WOFF2.
    readFile(join(root, "node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff")),
  ]);
  const ink = "#0b0b0b";
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", position: "relative", background: ink, fontFamily: "Bebas Neue" }}>
        <img src={`data:image/jpeg;base64,${poster.toString("base64")}`} width={1200} height={675} style={{ position: "absolute", top: -22, left: 0, width: 1200, height: 675, objectFit: "cover" }} />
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
          <div style={{ display: "flex", fontSize: 92, lineHeight: 0.9 }}>BLENDER ON CLOUD GPUS,</div>
          <div style={{ display: "flex", fontSize: 92, lineHeight: 0.9 }}>RUN BY YOUR AGENT.</div>
          <div style={{ display: "flex", fontSize: 92, lineHeight: 0.9, color: "#e8590c" }}>PAID BY THE SECOND.</div>
          <div style={{ display: "flex", alignItems: "center", marginTop: 18, fontSize: 36, lineHeight: 1, color: "#3a3833" }}>
            <img src={`data:image/svg+xml;base64,${Buffer.from(markFile({ size: 56 })).toString("base64")}`} width={56} height={56} style={{ marginRight: 14 }} />
            RENDR · FROM ${CHEAPEST.usdPerHour.toFixed(2)} AN HOUR
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: "Bebas Neue", data: font, weight: 400, style: "normal" }] },
  );
}
