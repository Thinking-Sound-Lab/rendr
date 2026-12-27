import type { ReactNode } from "react";

import { MAX_GPUS } from "../facts.ts";
import { Mark } from "../mark";
import { Demo } from "./demo";
import { film } from "./films.ts";
import css from "./mcp.module.css";

/** The top of the GPU page, public and signed in: an agent rendering a scene, and the way to start. `children` is a line under the title. */
export function GpuHero({ actions, children }: { actions: ReactNode; children?: ReactNode }) {
  return (
    <section className={css.hero} aria-labelledby="page-title">
      <div className={css.stage}>
        <Demo film={film("canyon")} title="Your agent" logo={<Mark size={17} />} prompt="Render canyon.blend in the cloud, and show me the estimate first." caption={Boolean(children)}
          steps={["Scene checked, nothing missing", "Estimate approved", `Frames split between ${MAX_GPUS} GPUs`, "Frames joined into a video"]} done="Your render is ready." />
      </div>
      <h1 id="page-title">Blender cloud rendering for AI agents</h1>
      {children && <p className={css.lede}>{children}</p>}
      <div className={css.actions}>{actions}</div>
    </section>
  );
}
