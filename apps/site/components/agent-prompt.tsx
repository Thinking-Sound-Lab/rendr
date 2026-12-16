import { CopyButton } from "./copy-button";
import { SectionHead } from "./section-head";

const points = [
  ["Approve the sign-in.", "Your agent installs Rendr and opens a browser so you can connect your account."],
  ["Choose a starting point.", "Use /rendr-animation for a film or /rendr-gpu for a Blender project."],
  ["Review the estimate.", "Ask your agent to show you the cost before you approve any paid work."],
] as const;

export function AgentPrompt({ prompt, origin }: { prompt: string; origin: string }) {
  return (
    <section className="section" id="start" aria-labelledby="start-title">
      <div className="wrap">
        <SectionHead id="start-title" sticker="terminal" title="Connect Rendr to your agent." lede="Paste this setup prompt into Claude or Codex in a project folder. You only need to set up once per computer." />
        <div className="handoff">
          <div>
            <ol className="points">
              {points.map(([lead, rest]) => (
                <li key={lead}>
                  <b>{lead}</b> <span>{rest}</span>
                </li>
              ))}
            </ol>
            <p className="by-hand">
              Or install it yourself with <code>curl -fsSL {origin}/install | sh</code>
            </p>
          </div>
          <div className="handoff-art">
            <div className="window">
              <p className="window-bar">
                <i />
                <i />
                <i />
                <span>Setup prompt</span>
              </p>
              <pre className="prompt-text">{prompt}</pre>
              <div className="window-foot">
                <CopyButton value={prompt} text="Copy setup prompt" className="btn btn-ink btn-block" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
