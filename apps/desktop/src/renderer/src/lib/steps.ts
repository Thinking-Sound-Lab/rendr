import type { ChatItem, ToolCategory } from "../../../shared/api.ts";

type ToolItem = Extract<ChatItem, { kind: "tool" }>;

/** A tool call or a stretch of thinking: the work between two messages. */
export type Step = ToolItem | Extract<ChatItem, { kind: "reasoning" }>;

/** What the thread shows: messages, and the steps between them folded into one row (after T3 Code's work log). */
export type Block = { kind: "item"; item: ChatItem } | { kind: "steps"; id: string; steps: Step[] };

export function toBlocks(items: ChatItem[]): Block[] {
  const blocks: Block[] = [];
  for (const item of items) {
    // Nothing to show yet; thinking that has started shows as "Thinking".
    if (item.kind === "assistant" && !item.text) continue;
    if (item.kind === "reasoning" && !item.text && !item.streaming) continue;
    // An answered approval folds away: its step shows how it went.
    if (item.kind === "approval" && item.status !== "pending") continue;
    if (item.kind === "tool" || item.kind === "reasoning") {
      const last = blocks.at(-1);
      if (last?.kind === "steps") last.steps.push(item);
      else blocks.push({ kind: "steps", id: item.id, steps: [item] });
    } else {
      blocks.push({ kind: "item", item });
    }
  }
  return blocks;
}

/** A tool's category; chats saved before tools had one are told by their title. */
export function categoryOf(tool: ToolItem): ToolCategory {
  if (tool.category) return tool.category;
  const { title, detail = "" } = tool;
  if (title.startsWith("Read ") || title.startsWith("Viewed ")) return "read";
  if (title.startsWith("Edited ") || title.startsWith("Wrote ")) return "edit";
  if (title.startsWith("Searched the web") || title.startsWith("Fetched ")) return "web";
  if (title.startsWith("Searched for ")) return "search";
  if (title.startsWith("Asked a helper agent")) return "agent";
  if (title === "Updated the to-do list") return "todo";
  // A command's detail is the command; other tools show their input as JSON.
  if (title.startsWith("Ran ") || (detail && !detail.startsWith("{"))) return "command";
  return "tool";
}

const LABELS: Record<ToolCategory, (count: number) => string> = {
  command: (n) => (n === 1 ? "Ran a command" : `Ran ${n} commands`),
  edit: (n) => (n === 1 ? "Edited a file" : `Edited ${n} files`),
  read: (n) => (n === 1 ? "Read a file" : `Read ${n} files`),
  search: (n) => (n === 1 ? "Searched files" : `Searched files ${n} times`),
  web: (n) => (n === 1 ? "Used the web" : `Used the web ${n} times`),
  agent: (n) => (n === 1 ? "Ran a helper agent" : `Ran ${n} helper agents`),
  image: (n) => (n === 1 ? "Made an image" : `Made ${n} images`),
  todo: () => "Updated the to-do list",
  tool: (n) => (n === 1 ? "Used a tool" : `Used ${n} tools`),
};

/** Commands and edits say most about what happened, so they're named first; generic tools last. */
const PRIORITY: Record<ToolCategory, number> = { command: 0, edit: 0, image: 0, read: 1, search: 1, web: 1, agent: 1, todo: 1, tool: 2 };

/**
 * One line for a run of steps: a lone tool's own title, "Thought" for thinking alone, or the two most telling
 * kinds of step ("Ran 3 commands and read 2 files"), with anything else counted after them.
 */
export function summarize(steps: Step[]): string {
  const tools = steps.filter((step): step is ToolItem => step.kind === "tool");
  if (tools.length === 0) return steps.length === 1 ? "Thought" : `Thought (×${steps.length})`;
  if (tools.length === 1) return tools[0]!.title;
  const counts = new Map<ToolCategory, number>();
  for (const tool of tools) counts.set(categoryOf(tool), (counts.get(categoryOf(tool)) ?? 0) + 1);
  const named = [...counts]
    .map(([category, count], order) => ({ category, count, order }))
    .sort((a, b) => PRIORITY[a.category] - PRIORITY[b.category] || a.order - b.order)
    .slice(0, 2)
    .sort((a, b) => a.order - b.order);
  const parts = named.map(({ category, count }) => LABELS[category](count));
  const others = tools.length - named.reduce((sum, { count }) => sum + count, 0);
  if (others > 0) parts.push(others === 1 ? "did 1 other thing" : `did ${others} other things`);
  return sentence(parts);
}

/** While the agent works on it: the step under way. */
export function liveLabel(steps: Step[]): string | undefined {
  const last = steps.at(-1);
  if (last?.kind === "tool" && last.status === "running") return last.title;
  if (last?.kind === "reasoning" && last.streaming) return "Thinking";
  return undefined;
}

/** ["Ran 2 commands", "Read a file"] → "Ran 2 commands and read a file". */
function sentence(parts: string[]): string {
  const [first = "", ...rest] = parts.map((part, index) => (index === 0 ? part : part.charAt(0).toLowerCase() + part.slice(1)));
  if (rest.length === 0) return first;
  if (rest.length === 1) return `${first} and ${rest[0]}`;
  return `${[first, ...rest.slice(0, -1)].join(", ")}, and ${rest.at(-1)}`;
}
