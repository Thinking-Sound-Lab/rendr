import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "rendr · cloud GPUs your agent can run",
  description:
    "Your agent starts an NVIDIA GPU in the cloud, does the work there, and switches it off. Blender is ready today; open-source models come next. Billed by the second from a balance in US dollars.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
