import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "rendr · a blender your agent can run",
  description:
    "rendr is for 3D YouTube creators. An agent builds a Blender scene on a cheap CPU, previews one frame, then uses the same GPU image to render, run an open-source model, and train a LoRA. The machine, the bucket, and the bill stay in your AWS account.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
