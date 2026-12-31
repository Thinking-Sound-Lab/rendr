import { Examples } from "../../../components/app/examples";
import { McpHero } from "../../../components/app/mcp";
import { Paste } from "../../../components/app/page";
import { Part } from "../../../components/app/shell";
import { SKILLS } from "../../../components/app/skills.ts";
import type { DashboardProps } from "./view.tsx";

const local = new Intl.ListFormat("en-GB").format(SKILLS.filter(skill => skill.local).map(({ name }) => name));

/**
 * Connecting an agent, as on the home page but without the lines that explain rendr to someone new, and what to ask it for. The
 * skills that work on the person's own files need the rendr command instead, which the prompt sets up.
 */
export function McpTab({ mcpUrl, prompt }: DashboardProps) {
  return (
    <>
      <McpHero url={mcpUrl} />
      <Part id="computer" title="Skills that run on your computer" lede={`${local} work in Claude and Codex on a Mac or Linux computer.`}>
        <Paste title="Paste this into your agent" value={prompt} />
      </Part>
      <Examples caption={false} />
    </>
  );
}
