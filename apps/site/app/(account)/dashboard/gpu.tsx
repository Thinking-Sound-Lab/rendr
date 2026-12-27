import { FilmGrid } from "../../../components/app/film-grid";
import { FILMS } from "../../../components/app/films.ts";
import { GpuHero } from "../../../components/app/gpu-hero";
import { Paste } from "../../../components/app/page";
import { GpuRates } from "../../../components/app/plan-cards";
import { ButtonLink, Part } from "../../../components/app/shell";
import { CopyButton } from "../../../components/copy-button";
import { planOptions } from "../../../lib/plan-options.ts";
import css from "./dashboard.module.css";
import type { DashboardProps } from "./view.tsx";

/** The GPU page's own content, with the rates for this account and how to set up the rendr command, which renders files on the person's computer. */
export function GpuTab({ subscription, prompt, installCommand }: DashboardProps) {
  const { current } = planOptions(subscription);
  return (
    <>
      <GpuHero actions={<><ButtonLink main href="#setup">Set up rendering</ButtonLink><ButtonLink href="#gpus">See GPU rates</ButtonLink></>} />
      <Part id="gpus" title="GPU rates"><GpuRates for={current?.plan ?? (subscription ? undefined : "prepaid")} /></Part>
      <Part id="setup" title="Render your own .blend files">
        <div className={css.setup}>
          <Paste title="Paste this into your agent" value={prompt} main />
          <div className={css.byhand}>
            <h3>Or set it up yourself</h3>
            <ol>
              <li>Install it. <span><code>{installCommand}</code><CopyButton value={installCommand} text="Copy" className={css.copy} /></span></li>
              <li>Sign in, and approve it in your browser. <code>rendr login</code></li>
              <li>See your credits and GPUs. <code>rendr whoami</code></li>
            </ol>
          </div>
        </div>
      </Part>
      <Part id="scenes" title="Rendered on these GPUs"><FilmGrid films={FILMS.filter(item => item.wide)} /></Part>
    </>
  );
}
