import type { ApiKey, Currency, Subscription } from "@rendr/core/account";

import { AppShell } from "../../../components/app/shell";
import { AccountFoot } from "./account-foot";
import { BillingTab } from "./billing";
import { DevicesTab } from "./devices";
import { GpuTab } from "./gpu";
import { McpTab } from "./mcp";

/** The dashboard's pages, as `?tab=` names them: the sidebar's two sections, then the account's. The first is the default. */
export const TABS = ["mcp", "gpu", "billing", "devices"] as const;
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

/** The dashboard: the home page's own frame, with the person's plan and account at the foot of its sidebar. */
export function DashboardView(props: DashboardProps) {
  const { tab } = props;
  return (
    <AppShell current={tab === "mcp" || tab === "gpu" ? tab : undefined} account={<AccountFoot {...props} />}>
      {tab === "mcp" && <McpTab {...props} />}
      {tab === "gpu" && <GpuTab {...props} />}
      {tab === "billing" && <BillingTab {...props} />}
      {tab === "devices" && <DevicesTab {...props} />}
    </AppShell>
  );
}
