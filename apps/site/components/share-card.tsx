import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { markFile } from "./mark-svg.ts";

export const SHARE_SIZE = { width: 1200, height: 630 };
/** The pictures' height, and how wide a 16:9 one is at it. */
const height = 542;
const WIDE = Math.round((height * 16) / 9);

/**
 * What a page shows when someone shares it: a sheet of the site's, with its words beside one picture or two stills of
 * Shorts. The pictures are JPEGs in public/, which is all the renderer reads. A wide one is cropped to its middle, or to `side`.
 */
export async function shareCard({ text, pictures, side = "center" }: { text: string; pictures: readonly string[]; side?: "center" | "left" }): Promise<ImageResponse> {
  const root = process.cwd();
  const [font, ...images] = await Promise.all([
    // The renderer reads WOFF, not WOFF2.
    readFile(join(root, "node_modules/@fontsource/geist/files/geist-latin-600-normal.woff")),
    ...pictures.map(picture => readFile(join(root, "public", picture))),
  ]);
  const width = images.length === 1 ? 500 : 288;
  const mark = `data:image/svg+xml;base64,${Buffer.from(markFile({ size: 54, tone: "dark" })).toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", padding: 20, background: "#121514", color: "#f5f1e8", fontFamily: "Geist" }}>
        <div style={{ display: "flex", justifyContent: "space-between", width: "100%", padding: 24, border: "1px solid #343836", borderRadius: 32, background: "#1c1e1d" }}>
          <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", width: images.length === 1 ? 560 : 496, padding: "16px 0 14px 22px" }}>
            <div style={{ display: "flex", alignItems: "center", fontSize: 44, letterSpacing: "-0.045em" }}><img src={mark} width={54} height={54} style={{ marginRight: 14 }} />rendr</div>
            <div style={{ display: "flex", fontSize: text.length > 44 ? 60 : 70, letterSpacing: "-0.045em", lineHeight: 1.06 }}>{text}</div>
          </div>
          <div style={{ display: "flex" }}>
            {images.map((image, index) => (
              // The renderer has no object-position, so the box does the cropping.
              <div key={index} style={{ display: "flex", justifyContent: side === "left" ? "flex-start" : "center", width, height, marginLeft: index ? 14 : 0, borderRadius: 18, overflow: "hidden" }}>
                <img src={`data:image/jpeg;base64,${image.toString("base64")}`} width={images.length === 1 ? WIDE : width} height={height} style={{ flexShrink: 0, objectFit: "cover" }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    { ...SHARE_SIZE, fonts: [{ name: "Geist", data: font, weight: 600, style: "normal" }] },
  );
}
