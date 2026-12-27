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
 * The top of the home page and the dashboard: pick an agent, watch it make a film, connect it to rendr's MCP server at
 * `url`. `children` is a line under the title for people new to rendr, who also get the small print.
 */
export function McpHero({ url, children }: { url: string; children?: ReactNode }) {
  const [agent, choose] = useState<AgentId>("claude");
  const [way, setWay] = useState<WayId>("claude");
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useId();
  const { name } = AGENTS.find(({ id }) => id === agent)!;
  const connect = () => {
    setWay(agent);
    dialog.current?.showModal();
  };
  return (
    <section className={css.hero} aria-labelledby="page-title">
      <Tabs label="Your agent" panel={panel} value={agent} onChange={choose} items={AGENTS.map(({ id, name }) => ({ id, label: name, icon: <AgentLogo agent={id} size={16} /> }))} />
      <div id={panel} role="tabpanel" aria-label={name} className={css.stage}>
        <Demo key={agent} film={SHOWS[agent]} title={name} logo={<AgentLogo agent={agent} size={15} />} caption={Boolean(children)}
          prompt={<>Use <RendrChip /> to make a 3D Short. {SHOWS[agent].prompt}</>}
          steps={["Script and storyboard", "Estimate approved: 100 credits", "3D sets and characters", "Voice, music and captions"]} done="Your video is ready." />
      </div>
      <h1 id="page-title">
        Generate 3D videos&nbsp;in{" "}
        <span className={css.names}>
          <span><i className={css.logo}><AgentLogo agent={agent} size={30} /></i>{name}</span> <span>with <i className={css.logo}><Mark size={36} /></i>Rendr</span>
        </span>
      </h1>
      {children && <p className={css.lede}>{children}</p>}
      <div className={css.actions}>
        <AddButton agent={agent} name={name} href={connection(agent, url).link?.href} onClick={connect} />
        <button type="button" className={shell.button} onClick={connect}>How to connect</button>
      </div>
      <GetConnected ref={dialog} way={way} choose={setWay} url={url} isNew={Boolean(children)} />
    </section>
  );
}
