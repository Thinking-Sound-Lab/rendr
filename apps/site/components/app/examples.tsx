"use client";

import { useId, useState } from "react";

import { shortPrompt } from "../../lib/prompt.ts";
import { CopyButton } from "../copy-button";
import { Mark } from "../mark";
import { film, type Film } from "./films.ts";
import { Loop } from "./loop";
import css from "./mcp.module.css";
import shell from "./shell.module.css";
import { Tabs } from "./tabs";

/** Films people can ask for, each with the prompt for one like it. */
export const EXAMPLES = [
  { id: "story", label: "Tell a story", heading: "A true story in 40 seconds", film: film("daily-pizza") },
  { id: "explain", label: "Explain something", heading: "Show what a camera can’t", film: film("dollar-test") },
  { id: "laugh", label: "Make them laugh", heading: "A comedy with a twist", film: film("burglars") },
] as const;

export type ExampleId = (typeof EXAMPLES)[number]["id"];

/** rendr's name in a prompt, the way agents show a connected tool. */
export function RendrChip() {
  return <span className={css.chip}><Mark size={15} />Rendr</span>;
}

/** What shortPrompt() says for a film like this one, as an agent would show it. */
export function ShortPrompt({ film }: { film: Film }) {
  return <p>Use <RendrChip /> to create a vertical 3D Short. {film.prompt} Ask before spending credits.</p>;
}

/** What to ask for. `caption` says where the pictures are from, for people new to rendr. */
export function Examples({ caption = true }: { caption?: boolean }) {
  const [chosen, choose] = useState<ExampleId>("story");
  const { heading, film: shown } = EXAMPLES.find(({ id }) => id === chosen)!;
  const panel = useId();
  return (
    <section className={css.examples} aria-label="What to ask for">
      <Tabs label="Kind of video" panel={panel} value={chosen} onChange={choose} items={EXAMPLES} />
      <div id={panel} role="tabpanel" aria-label={heading} className={css.example}>
        <div className={css.shots}>
          <img src={`/renders/${shown.name}-before-still.webp`} alt="" width="400" height="711" />
          <Loop key={shown.name} film={shown} />
          <img src={`/renders/${shown.name}-after-still.webp`} alt="" width="400" height="711" />
        </div>
        <div className={css.ask}>
          <h2>{heading}</h2>
          <ShortPrompt film={shown} />
          <CopyButton key={shown.name} value={shortPrompt(shown.prompt)} text="Copy prompt" className={shell.button} />
          {caption && <small>Three shots from {shown.title}, made with Rendr. The prompt is an example for a film like it.</small>}
        </div>
      </div>
    </section>
  );
}
