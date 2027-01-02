import type { ComponentProps, ReactNode } from "react";

import { longDate } from "../../lib/blog.ts";
import { PAGES } from "../../lib/pages.ts";
import { siteOrigin } from "../../lib/site.ts";
import { SKILL_DOWNLOAD } from "../../lib/skill-links.ts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import { CopyButton } from "../copy-button";
import { Icon, type IconName } from "../icons";
import { GALLERIES } from "./galleries.ts";
import { Gallery } from "./gallery";
import { Breadcrumbs } from "./page";
import { ProductPage, trailOf } from "./product-page";
import shell from "./shell.module.css";
import css from "./skill-page.module.css";
import { SkillLink } from "./skill-link";
import { OUTPUTS, SKILLS, type Skill } from "./skills.ts";

interface Top {
  page: Skill["page"];
  /** What it's for, in a sentence under its name. */
  use: string;
  /** What it does, in a few sentences under the price. */
  about: string;
  /** What a buyer needs to know at a glance: the file they get, and what it runs on. */
  facts: readonly (readonly [icon: IconName, text: string])[];
  goodFor: readonly string[];
  /** A line under the pictures, on how they were made. */
  note: string;
}

const names = new Intl.ListFormat("en").format(SKILLS.map(skill => skill.name));

/**
 * One skill's page: what it makes beside its price and the ways to get it, then its parts and questions. Skills aren't sold one by
 * one, so the price is always said to be for all five. It shows no rating, download count or like: rendr keeps none.
 */
export function SkillPage({ use, about, facts, goodFor, note, ...page }: Top & Omit<ComponentProps<typeof ProductPage>, "page" | "top" | "wide">): ReactNode {
  return <ProductPage {...page} wide top={<SkillTop page={page.page} use={use} about={about} facts={facts} goodFor={goodFor} note={note} />} />;
}

async function SkillTop({ page, use, about, facts, goodFor, note }: Top) {
  const { name, output, isNew, updated } = SKILLS.find(skill => skill.page === page)!;
  const url = await siteOrigin() + PAGES[page].path;
  return (
    <div className={css.top}>
      <Breadcrumbs trail={trailOf(page)} />
      <Gallery name={name} shots={GALLERIES[page]} note={note} />
      <section className={css.card} aria-labelledby="page-title">
        <div className={css.name}>
          <div><h1 id="page-title">{name}</h1>{isNew && <span>New</span>}</div>
          <CopyButton value={url} label="Copy link" icon="link" className={css.round} />
        </div>
        <p className={css.use}>{use}</p>
        <ul className={css.facts}>
          <li><Icon name={OUTPUTS.find(({ name }) => name === output)!.icon} />{output}</li>
          {facts.map(([icon, text]) => <li key={text}><Icon name={icon} />{text}</li>)}
        </ul>
        <div className={css.price}>
          <p><b>{SKILL_PRICE}</b> once, for all five skills</p>
          <SkillLink cardClass={`${shell.button} ${shell.primary}`} />
        </div>
        <details className={css.what}>
          <summary><Icon name="question" size={15} /><span>What do I get for {SKILL_PRICE}?</span></summary>
          <ul>
            <li>One ZIP with all five skills: {names}.</li>
            <li>They’re yours to keep, for Claude, Codex and other agents that run commands on your computer.</li>
            <li>Updates, new skills and credits aren’t included. Those come with a plan.</li>
          </ul>
        </details>
        <a className={css.plan} href={PAGES.pricing.path}>
          <i><Icon name="key" size={22} /></i>
          <span><b>Subscribe: all five skills and monthly credits</b>For AI voiceover, music and cloud GPUs. Updates and new skills included.</span>
          <Icon name="right" size={16} />
        </a>
        <div className={css.ways}>
          <a className={`${shell.button} ${shell.primary}`} href="#install"><Icon name="plug" />Install in your agent</a>
          <a className={shell.button} href={SKILL_DOWNLOAD}><Icon name="download" />Download ZIP</a>
        </div>
        <p className={css.about}>{about}</p>
        <div className={css.end}>
          <p id="good-for">Good for</p>
          <ul aria-labelledby="good-for">{goodFor.map(text => <li key={text}>{text}</li>)}</ul>
          <p>Updated <time dateTime={updated}>{longDate(updated)}</time></p>
        </div>
      </section>
    </div>
  );
}
