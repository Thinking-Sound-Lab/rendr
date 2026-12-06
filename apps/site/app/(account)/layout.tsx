import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Mark } from "../../components/mark";
import "./account.css";

export const metadata: Metadata = {
  title: "rendr",
  robots: { index: false },
};

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="header">
        <a className="brand" href="/">
          <Mark />
          rendr
        </a>
      </header>
      <main className="account">{children}</main>
    </>
  );
}
