import type { Metadata } from "next";
import type { ReactNode } from "react";

import "./account.css";

export const metadata: Metadata = {
  title: "rendr",
  robots: { index: false },
};

/**
 * The signed-in pages. Each draws its own frame: sign-in and device approval are dark (auth-shell.tsx, account.css),
 * the dashboard is drawn like the home page (dashboard/view.tsx, dashboard.css).
 */
export default function AccountLayout({ children }: { children: ReactNode }) {
  return children;
}
