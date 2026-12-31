"use client";

import { useId, useRef, useState, type ReactNode } from "react";

import { AGENTS, connection, type AgentId, type WayId } from "../../lib/agents.ts";
import { Mark } from "../mark";
import { AgentLogo } from "./agent-logo";
import { AddButton, GetConnected } from "./connect";
import { Demo } from "./demo";
import { RendrChip } from "./examples";
import { film, type Film } from "./films.ts";
import css from "./mcp.module.css";
import shell from "./shell.module.css";
import { Tabs } from "./tabs";

/** The film each agent's window shows. */
const SHOWS: Record<AgentId, Film> = { claude: film("daily-pizza"), chatgpt: film("dollar-test"), cursor: film("behind-the-mirror") };

/**
 * Pick an agent, watch it make a film, connect it to rendr's MCP server at `url`: the top of the dashboard's Connect page and,
 * with `below`, a part further down the home page. `children` is a line under the title for people new to rendr, who also
 * get the small print.
 */
export function McpHero({ url, below = false, children }: { url: string; below?: boolean; children?: ReactNode }) {
  const [agent, choose] = useState<AgentId>("claude");
  const [way, setWay] = useState<WayId>("claude");
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useId();
  const { name } = AGENTS.find(({ id }) => id === agent)!;
  const Heading = below ? "h2" : "h1";
  const title = below ? "connect-heading" : "page-title";
  const connect = () => {
    setWay(agent);
    dialog.current?.showModal();
  };
  return (
    <section className={css.hero} id={below ? "connect" : undefined} data-below={below || undefined} aria-labelledby={title}>
      <Tabs label="Your agent" panel={panel} value={agent} onChange={choose} items={AGENTS.map(({ id, name }) => ({ id, label: name, icon: <AgentLogo agent={id} size={16} /> }))} />
      <div id={panel} role="tabpanel" aria-label={name} className={css.stage}>
        <Demo key={agent} film={SHOWS[agent]} title={name} logo={<AgentLogo agent={agent} size={15} />} caption={Boolean(children)}
          prompt={<>Use <RendrChip /> to make a 3D Short. {SHOWS[agent].prompt}</>}
          steps={["Script and storyboard", "Estimate approved: 100 credits", "3D sets and characters", "Voice, music and captions"]} done="Your video is ready." />
      </div>
      <Heading id={title}>
        Generate 3D videos&nbsp;in{" "}
        <span className={css.names}>
          <span><i className={css.logo}><AgentLogo agent={agent} size={30} /></i>{name}</span> <span>with <i className={css.logo}><Mark size={36} /></i>Rendr</span>
        </span>
      </Heading>
      {children && <p className={css.lede}>{children}</p>}
      <div className={css.actions}>
        <AddButton agent={agent} name={name} href={connection(agent, url).link?.href} onClick={connect} />
        <button type="button" className={shell.button} onClick={connect}>How to connect</button>
      </div>
      <GetConnected ref={dialog} way={way} choose={setWay} url={url} isNew={Boolean(children)} />
    </section>
  );
}
