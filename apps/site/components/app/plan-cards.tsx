import { formatPrice, GPU_CREDITS, PLAN_IDS, PLANS, PRICES, type Currency, type Plan } from "@rendr/core/account";
import { MACHINES } from "@rendr/core/catalog";
import type { ReactNode } from "react";

import { BUY_SKILL } from "../../lib/onboarding.ts";
import { PAGES } from "../../lib/pages.ts";
import { SKILL_PRICE } from "../../lib/skill-price.ts";
import { Icon } from "../icons";
import { GPU_RATES } from "../prices";
import { gpuCard, gpuName } from "./gpus.ts";
import { SilentLoop } from "./loop";
import css from "./plan-cards.module.css";
import { SkillLabel } from "./ways-in";

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** The plan picked out for people who don't know which to choose. */
export const POPULAR: Plan = "pro";

/** How often a plan's credits make a finished Short, which takes about 100. */
function pace(credits: number): string {
  const week = Math.floor(credits / 100 / 4);
  if (week >= 7) return "For a Short every day";
  if (week > 1) return `For ${week} Shorts a week`;
  return week === 1 ? "For a Short every week" : "For your first Shorts";
}

function Tick({ children, missing = false }: { children: ReactNode; missing?: boolean }) {
  return (
    <li data-missing={missing || undefined}>
      <Icon name={missing ? "cross" : "check"} size={15} />
      <span>{missing && <span className="visually-hidden">Not included: </span>}{children}</span>
    </li>
  );
}

/** One monthly plan. `children` is the way to get it: a link, or a form (see `choose` in plan-cards.module.css). */
export function PlanCard({ id, currency, badge, children }: { id: Plan; currency: Currency; badge?: string; children?: ReactNode }) {
  const { name, gpus, machines } = PLANS[id];
  const { amount, credits } = PRICES[currency][id];
  return (
    <article className={css.plan} id={`plan-${id}`}>
      <div className={css.card} data-plan={id}>
        <div className={css.name}><h3>{name}</h3>{badge && <span>{badge}</span>}</div>
        <p className={css.for}>{pace(credits)}</p>
        <p className={css.price}><b>{formatPrice(amount, currency)}</b> / month</p>
        {children}
      </div>
      <div className={css.credits}>
        <p><b>{credits.toLocaleString("en-US")} credits</b> / month</p>
        <ul>
          <li>About <b>{credits / 100}</b> finished Shorts</li>
          <li>Or <b>{Math.floor(credits / GPU_CREDITS["g6.xlarge"])}</b> hours on an L4 GPU</li>
        </ul>
      </div>
      <ul className={css.gives}>
        <Tick>{gpus === 1 ? "1 GPU at a time" : `Up to ${gpus} GPUs at once`}</Tick>
        <Tick>{list.format(machines.map(type => gpuName(MACHINES[type])))}</Tick>
        <Tick>Voiceover, music and sound effects</Tick>
        <Tick>Both animation skills, with updates</Tick>
      </ul>
    </article>
  );
}

/** The 3D animation skill, sold once. */
export function SkillCard({ children }: { children: ReactNode }) {
  return (
    <article className={css.plan} id="plan-skill">
      <div className={css.card} data-plan="skill">
        <div className={css.name}><h3>{PAGES.skill.name}</h3></div>
        <p className={css.for}>For your own computer</p>
        <p className={css.price}><b>{SKILL_PRICE}</b> once</p>
        {children}
      </div>
      <div className={css.credits}>
        <p><b>No subscription</b></p>
        <ul><li>Uses your own Blender</li><li>And your own voice</li></ul>
      </div>
      <ul className={css.gives}>
        <Tick><a href={PAGES.skill.path}>Two skills for your AI agent</a></Tick>
        <Tick missing>Credits and cloud GPUs</Tick>
        <Tick missing>AI voiceover</Tick>
        <Tick missing>Updates and new skills</Tick>
      </ul>
    </article>
  );
}

/** What rendr sells, side by side on /pricing: the monthly plans, and the 3D animation skill. */
export function PlanCards({ currency }: { currency: Currency }) {
  return (
    <div className={css.plans} data-cards={4}>
      {PLAN_IDS.map(id => (
        <PlanCard key={id} id={id} currency={currency} badge={id === POPULAR ? "Most popular" : undefined}>
          <a className={css.choose} href={`/dashboard?tab=billing#plan-${id}`}>Get {PLANS[id].name}</a>
        </PlanCard>
      ))}
      <SkillCard><a className={css.choose} href={BUY_SKILL}><SkillLabel /></a></SkillCard>
    </div>
  );
}

/**
 * Every GPU with its rate, which the Terms say the home page shows. `for` is whose rates they are: a plan's, whose GPUs are
 * marked, or an account's with only a prepaid balance, which pays in dollars and can use them all.
 */
export function GpuRates({ for: whose }: { for?: Plan | "prepaid" }) {
  return (
    <ul className={css.gpus}>
      {GPU_RATES.map(({ machine, credits, plans }) => (
        <li key={machine.instanceType}>
          <div className={css.picture}><SilentLoop src={`${gpuCard(machine)}.mp4`} poster={`${gpuCard(machine)}.webp`} width={720} height={480} /></div>
          <h3>{gpuName(machine)}</h3>
          <p>{machine.gpuMemoryGb} GB of memory</p>
          <p className={css.rate}><b>{whose === "prepaid" ? `$${machine.usdPerHour.toFixed(2)}` : credits}</b> {whose !== "prepaid" && "credits "}an hour</p>
          {whose === "prepaid" ? null
            : plans.some(id => id === whose) ? <p className={css.included}><Icon name="check" size={13} />In your plan</p>
              : <p>{plans.length === PLAN_IDS.length ? "On every plan" : `On ${list.format(plans.map(id => PLANS[id].name))}`}</p>}
        </li>
      ))}
    </ul>
  );
}

/** The home page's prices: where plans start, and the GPU rates. All of it is on /pricing. */
export function PricesInShort({ currency }: { currency: Currency }) {
  return (
    <>
      <p className={css.short}>
        {PLAN_IDS.map(id => <span key={id}><b>{PLANS[id].name}</b> {formatPrice(PRICES[currency][id].amount, currency)} a month, {PRICES[currency][id].credits.toLocaleString("en-US")} credits</span>)}
      </p>
      <GpuRates />
    </>
  );
}

/** Rows with a name each. Wide ones scroll by themselves, with the keyboard too. */
export function Table({ label, head, rows }: { label: string; head?: readonly string[]; rows: readonly (readonly string[])[] }) {
  return (
    <div className={css.table} tabIndex={0} role="region" aria-label={label}>
      <table>
        {head && <thead><tr>{head.map((text, index) => <th scope="col" key={index}>{text || <span className="visually-hidden">Compare</span>}</th>)}</tr></thead>}
        <tbody>{rows.map(([first, ...cells]) => <tr key={first}><th scope="row">{first}</th>{cells.map((cell, index) => <td key={index}>{cell}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
