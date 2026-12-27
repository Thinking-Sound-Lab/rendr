/**
 * The agents the home page offers to connect, and how each one adds Rendr's MCP server. Each one's sign-in has to be able
 * to come back to it: its callback is on the list in core's mcp-oauth.ts, and packages/mcp/test/remote.test.ts checks them.
 */
export const AGENTS = [
  { id: "claude", name: "Claude" },
  { id: "chatgpt", name: "ChatGPT" },
  { id: "cursor", name: "Cursor" },
] as const;

export type AgentId = (typeof AGENTS)[number]["id"];
export type WayId = AgentId | "terminal";

/** Every way "Get connected" shows: the agents, and Claude in a terminal. */
export const WAYS: readonly { id: WayId; name: string; logo: AgentId }[] = [
  ...AGENTS.map(({ id, name }) => ({ id, name, logo: id })),
  { id: "terminal", name: "Terminal", logo: "claude" },
];

export interface Connection {
  /** The first step, and a line under it. */
  title: string;
  text?: string;
  /** A link that opens the agent with Rendr filled in, and what to copy to do it by hand. */
  link?: { href: string; byHand: { label: string; text: string } };
  /** What to paste, where there's no such link. */
  paste?: string;
  /** A link to a new chat with `prompt` in it, which waits for the person to send it. */
  open?: (prompt: string) => string;
  /** Where a prompt is pasted without one. */
  chat?: string;
}

/** How to add the MCP server at `url`, from each agent's own docs (checked December 27, 2026). */
export function connection(way: WayId, url: string): Connection {
  switch (way) {
    // claude.com/docs/connectors/building/directory-vs-custom
    case "claude":
      return {
        title: "Add the connector",
        link: {
          href: `https://claude.ai/customize/connectors?${new URLSearchParams({ modal: "add-custom-connector", connectorName: "Rendr", connectorUrl: url })}`,
          byHand: { label: "Or copy the URL", text: url },
        },
        // Claude documents `q` for its desktop app's claude:// links, not for the web, where the chat may open empty.
        open: prompt => `https://claude.ai/new?q=${encodeURIComponent(prompt)}`,
      };
    // help.openai.com/en/articles/12584461
    case "chatgpt":
      return {
        title: "Add the connector",
        text: "On a Business, Enterprise or Edu plan, open Plugins, select the plus button, then Add custom MCP server. Name it Rendr, paste this URL and choose OAuth.",
        paste: url,
        chat: "a ChatGPT chat",
      };
    // docs.grok.com/build/agents-window/reference/deeplinks: Cursor's new name is Grok Build, and its links still say cursor.
    case "cursor":
      return {
        title: "Add the connector",
        link: {
          href: `cursor://anysphere.cursor-deeplink/mcp/install?name=rendr&config=${encodeURIComponent(btoa(JSON.stringify({ url })))}`,
          byHand: { label: "Or copy for mcp.json", text: JSON.stringify({ mcpServers: { rendr: { url } } }, null, 2) },
        },
        open: prompt => `cursor://anysphere.cursor-deeplink/prompt?text=${encodeURIComponent(prompt)}`,
      };
    case "terminal":
      return {
        title: "Run this in your terminal",
        text: "Then type /mcp in Claude, and sign in to Rendr.",
        paste: `claude mcp add --transport http rendr ${url}`,
        chat: "Claude",
      };
  }
}
