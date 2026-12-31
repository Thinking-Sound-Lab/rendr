import { Examples } from "../../../components/app/examples";
import { McpHero } from "../../../components/app/mcp";
import type { DashboardProps } from "./view.tsx";

/** Connecting an agent, as on the home page but without the lines that explain rendr to someone new, and what to ask it for. */
export function McpTab({ mcpUrl }: DashboardProps) {
  return <><McpHero url={mcpUrl} /><Examples caption={false} /></>;
}
