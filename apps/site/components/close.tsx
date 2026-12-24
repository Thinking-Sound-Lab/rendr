import type { ReactNode } from "react";

import { CopyButton } from "./copy-button";
import { STILLS } from "./renders.ts";

/** The end of every public page: the way in, on the last, black page. */
export function Close({ origin, title = "Start your 3D channel", actions, children }: {
  origin: string;
  title?: string;
  /** In place of "Get started" and the MCP URL. */
  actions?: ReactNode;
  children?: string;
}) {
  return (
    <section className="close" id="start" aria-labelledby="close-title">
      <div className="wrap close-grid">
        <div className="close-copy">
          <h2 id="close-title">{title}</h2>
          <p>{children ?? "Connect Rendr to Claude or Codex, give it a topic, and read the script and the estimate before anything renders."}</p>
          <div className="hero-actions">
            {actions ?? <>
              <a className="btn btn-mark" href="/dashboard">Get started</a>
              <CopyButton value={origin + "/mcp"} text="Copy MCP URL" className="btn btn-light" />
            </>}
          </div>
        </div>
        <div className="close-art" aria-hidden="true">
          <img src={STILLS.tracksSmall} alt="" width="1200" height="675" loading="lazy" decoding="async" />
        </div>
      </div>
    </section>
  );
}
