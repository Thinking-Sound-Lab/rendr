import type { ReactNode } from "react";

import { AGENTS } from "../../lib/agents.ts";
import { PAGES } from "../../lib/pages.ts";
import { Icon } from "../icons";
import { AgentLogo } from "./agent-logo";
import { ConnectButton } from "./connect";
import css from "./landing.module.css";
import { CardGrid, SkillTile } from "./library-card";
import { byOutput, countSkills, SKILLS } from "./skills.ts";
import { Tiles } from "./tiles";

/** The top of the landing page: what rendr is, over rows of drawings, the ways on, and the agents it works with. `url` is rendr's MCP server. */
export function LandingHero({ title, url }: { title: string; url: string }) {
  return (
    <section className={css.hero} aria-labelledby="page-title">
      <h1 id="page-title">{title}</h1>
      <Tiles />
      <div className={css.actions}>
        <a href="#skills">Browse skills<Icon name="below" size={14} /></a>
        <ConnectButton url={url}><Icon name="plug" size={16} />Connect your agent</ConnectButton>
      </div>
      <div className={css.agents}>
        <p>Works with</p>
        <ul>{AGENTS.map(({ id, name }) => <li key={id} title={name}><AgentLogo agent={id} size={19} /><span className="visually-hidden">{name}</span></li>)}</ul>
      </div>
    </section>
  );
}

/** What the skills make, each with how many there are, which opens the library at them. */
export function Outputs() {
  return (
    <nav className={css.outputs} aria-label="Skills by output">
      {byOutput.map(({ id, name, skills }) => (
        <a key={id} href={`${PAGES.skills.path}?output=${id}`}>
          {/* One picture from each of its skills, or three from its only one. */}
          <span className={css.thumb}>{(skills.length > 1 ? skills.map(({ cover }) => cover.sides?.[1] ?? cover.still) : [skills[0]!.cover.sides![0], skills[0]!.cover.still, skills[0]!.cover.sides![1]]).map(src => <img key={src} src={src} alt="" width="400" height="711" decoding="async" />)}</span>
          <span><b>{name}</b>{countSkills(skills.length)}</span>
          <Icon name="right" size={16} />
        </a>
      ))}
    </nav>
  );
}

/** Every skill's card. `children` is a line beside the title. */
export function SkillCards({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={css.skills} id="skills" aria-labelledby="skills-title">
      <header>
        <div><h2 id="skills-title">{title}</h2><p>{children}</p></div>
        <a href={PAGES.skills.path}>View all skills<Icon name="right" size={14} /></a>
      </header>
      <CardGrid size="five">{SKILLS.map(skill => <SkillTile key={skill.page} skill={skill} level={3} />)}</CardGrid>
    </section>
  );
}
