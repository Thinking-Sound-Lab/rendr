import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "rendr",
  robots: { index: false },
};

/**
 * Signing in, onboarding, approving a sign-in and the dashboard, all drawn like the app (components/app/shell.tsx). The
 * dashboard and the paywall use its frame, and the others are one narrow column beside a film (auth-shell.tsx).
 */
export default function AccountLayout({ children }: { children: ReactNode }) {
  return children;
}
