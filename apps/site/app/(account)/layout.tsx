import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./account.css";

export const metadata: Metadata = {
  title: "rendr",
  robots: { index: false },
};

/** The signed-in pages are rendr's app: dark, in account.css. Each page draws its own frame. */
export default function AccountLayout({ children }: { children: ReactNode }) {
  return <div className="app-root">{children}</div>;
}
