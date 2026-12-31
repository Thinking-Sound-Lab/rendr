import type { ReactNode } from "react";

import { Icon, type IconName } from "../icons";
import { AgentLogo } from "./agent-logo";
import { loop, shots, still, type Film, type Kind } from "./films.ts";
import css from "./library-card.module.css";
import { SilentLoop } from "./loop";
import { skillHref, type Category, type Skill } from "./skills.ts";

type Level = 2 | 3;

/** A film's kind, as one film's tag. */
const KIND: Record<Kind, string> = { "True stories": "True story", Fiction: "Fiction", Explainers: "Explainer", Scenes: "Scene" };
const ICON: Record<Category, IconName> = { "3D animation": "cube", "Blender rendering": "gpu", "Video editing": "scissors" };

/** 40 is 0:40. */
export const clock = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

/**
 * A card of the library: a 16:9 picture with a tag, what kind of thing it is and a figure on it, then its name and a line.
 * `title` holds the card's one link or button, which the whole card answers to. A Short is as wide as a third of the picture, so it
 * plays between two of its other shots.
 */
function Card({ level, cover, tag, main = false, icon, figure, title, aside, by, short = false }: {
  level: Level;
  cover: Skill["cover"];
  tag: string;
  /** Whether it's one of the skills, whose tag is orange. */
  main?: boolean;
  icon: IconName;
  figure: ReactNode;
  title: ReactNode;
  aside: ReactNode;
  by: string;
  /** Whether `by` stops at the end of its line. */
  short?: boolean;
}) {
  const Heading = level === 2 ? "h2" : "h3";
  const { loop, still, sides, width, height } = cover;
  const side = (src: string) => <img src={src} alt="" width="400" height="711" loading="lazy" decoding="async" />;
  return (
    <li className={css.card}>
      <div className={css.picture} data-sides={sides ? true : undefined}>
        {sides && side(sides[0])}
        <SilentLoop src={loop} poster={still} width={width} height={height} />
        {sides && side(sides[1])}
        <span className={css.tag} data-main={main || undefined}>{tag}</span>
        <span className={css.type}><Icon name={icon} size={14} /></span>
        <span className={css.figure}>{figure}</span>
      </div>
      <div className={css.name}><Heading>{title}</Heading>{aside}</div>
      <p className={css.by} data-short={short || undefined}>{by}</p>
    </li>
  );
}

/** One of rendr's skills, which opens its page. */
export function SkillTile({ skill, included = false }: { skill: Skill; included?: boolean }) {
  const { name, promise, price, category, agents, cover } = skill;
  return (
    <Card level={2} cover={cover} main tag="Skill" icon={ICON[category]} figure={included ? "In your plan" : price} title={<a href={skillHref(skill)}>{name}</a>} by={promise}
      aside={<span className={css.agents} role="img" aria-label={`Works with ${agents.map(agent => agent.name).join(", ")}`}>{agents.map(({ id }) => <i key={id}><AgentLogo agent={id} size={12} /></i>)}</span>} />
  );
}

/** A film made with them, which opens it with sound. */
export function FilmTile({ film, level = 2, onOpen }: { film: Film; level?: Level; onOpen: () => void }) {
  const cover = { loop: loop(film), still: still(film), ...(film.wide ? { width: 640, height: 360 } : { width: 432, height: 768, sides: shots(film.name) }) };
  return (
    <Card level={level} cover={cover} tag={KIND[film.kind]} icon={film.wide ? "screen" : "phone"} figure={<><Icon name="play" size={10} />{clock(film.seconds)}</>}
      title={<button type="button" onClick={onOpen}><span className="visually-hidden">Watch </span>{film.title}</button>}
      aside={<span className={css.look}>{film.look}</span>}
      by={film.about} short />
  );
}

/** Cards side by side: at most four, or two with `large`. */
export function CardGrid({ large = false, children }: { large?: boolean; children: ReactNode }) {
  return <ul className={css.grid} data-large={large || undefined}>{children}</ul>;
}
