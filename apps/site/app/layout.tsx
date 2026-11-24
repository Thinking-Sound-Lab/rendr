import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "rendr · a blender your agent can run",
  description:
    "rendr is for 3D YouTube creators. An agent builds a Blender scene in the cloud, and one preview frame comes back. The same GPU image renders the scene, runs an open-source model, and trains a LoRA. The machine, the bucket, and the bill stay in your AWS account, and the machine deletes itself when the job ends.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
