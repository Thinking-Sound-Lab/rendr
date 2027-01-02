import type { ApiKey, Currency, Subscription } from "@rendr/core/account";

import { AppShell } from "../../../components/app/shell";
import { AccountMenu } from "./account-menu";
import { BillingTab } from "./billing";
import { DevicesTab } from "./devices";
import { GpuTab } from "./gpu";
import { McpTab } from "./mcp";
import { SkillsTab } from "./skills";

/** The dashboard's pages, as `?tab=` names them, in the header's order, but for the GPUs, which are in the account menu. The first is the default. */
export const TABS = ["skills", "mcp", "gpu", "billing", "devices"] as const;
export type DashboardTab = (typeof TABS)[number];

export interface DashboardProps {
  tab: DashboardTab;
  email: string;
  name?: string;
  balanceMicros: number;
  /** The prices to show this visitor: rupees in India, dollars elsewhere. Dodo charges by billing address. */
  currency: Currency;
  subscription?: Subscription;
  paymentNotice?: string;
  credits: { kind: string; credits: number; at: number }[];
  /** rendr's MCP server, for agents to connect to. */
  mcpUrl: string;
  /** What to paste into an agent to set up the rendr command (lib/prompt.ts), and the one line that installs it by hand. */
  prompt: string;
  installCommand: string;
  devices: Pick<ApiKey, "id" | "name" | "createdAt" | "lastUsedAt">[];
}

/** The dashboard: the public pages' own frame, with its own menus and the person's credits and account at the header's end. */
export function DashboardView(props: DashboardProps) {
  const { tab } = props;
  return (
    <AppShell current={tab === "mcp" ? "connect" : tab === "gpu" ? undefined : tab} account={<AccountMenu {...props} />}>
      {tab === "skills" && <SkillsTab {...props} />}
      {tab === "mcp" && <McpTab {...props} />}
      {tab === "gpu" && <GpuTab {...props} />}
      {tab === "billing" && <BillingTab {...props} />}
      {tab === "devices" && <DevicesTab {...props} />}
    </AppShell>
  );
}
