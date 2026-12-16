import { CopyButton } from "./copy-button";
import { STILLS } from "./renders";

export function Close({ origin }: { origin: string }) {
  return (
    <section className="close" id="start" aria-labelledby="close-title">
      <div className="wrap close-grid">
        <div className="close-copy">
          <h2 id="close-title">Make your first 3D Short</h2>
          <p>Add Rendr to your agent’s MCP settings and sign in.</p>
          <div className="hero-actions">
            <a className="btn btn-light" href="/dashboard">Get started</a>
            <CopyButton value={origin + "/mcp"} text="Copy MCP URL" className="btn btn-light" />
          </div>
        </div>
        <div className="close-art" aria-hidden="true">
          <img src={STILLS.tracksSmall} alt="" loading="lazy" decoding="async" />
        </div>
      </div>
    </section>
  );
}
