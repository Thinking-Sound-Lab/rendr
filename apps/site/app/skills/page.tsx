import type { Metadata } from "next";

import { Library } from "../../components/app/library";
import { AppShell } from "../../components/app/shell";
import { PAGES } from "../../lib/pages.ts";
import { breadcrumbNode, jsonLd, metadataFor } from "../../lib/seo.ts";
import { siteOrigin } from "../../lib/site.ts";

export const metadata: Metadata = metadataFor("skills");

/** The library: every skill, by what it makes. */
export default async function Page() {
  const origin = await siteOrigin();
  return (
    <AppShell current="skills" jsonLd={jsonLd(origin, [breadcrumbNode(origin, [PAGES.skills])])}>
      <Library title="Agent Skills Library" />
    </AppShell>
  );
}
