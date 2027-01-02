import type { Metadata } from "next";

import { PageHead } from "../components/app/page";
import { AppShell, ButtonLink } from "../components/app/shell";
import { PAGES } from "../lib/pages.ts";

export const metadata: Metadata = { title: "Page not found · rendr" };

export default function NotFound() {
  return (
    <AppShell>
      <PageHead title="This page isn’t here" lede="The address may have changed, or it was mistyped."
        actions={<><ButtonLink main href="/">See the skills</ButtonLink><ButtonLink href={PAGES.blog.path}>Read the guides</ButtonLink></>} />
    </AppShell>
  );
}
