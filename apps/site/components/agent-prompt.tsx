import { CopyButton } from "./copy-button";
import { IDLE_MINUTES } from "./facts";
import { SectionHead } from "./section-head";

const points = [
  ["It sets itself up.", "It installs the rendr command and signs it in through your browser."],
  ["It asks before it spends.", "rendr's guide tells it to say what a step will start and what it costs, and to wait for your OK before a GPU comes on."],
  ["It switches off.", `Machines turn off when your agent is done, or after ${IDLE_MINUTES} idle minutes.`],
] as const;

export function AgentPrompt({ prompt, origin }: { prompt: string; origin: string }) {
  return (
    <section className="section" id="start" aria-labelledby="start-title">
      <div className="wrap">
        <SectionHead id="start-title" sticker="terminal" title="Hand it to your agent." lede="One prompt sets rendr up in Claude, Codex, Cursor or any agent that can run terminal commands." />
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
              Or install it yourself: <code>curl -fsSL {origin}/install | sh</code>
            </p>
          </div>
          <div className="handoff-art">
            <div className="window">
              <p className="window-bar">
                <i />
                <i />
                <i />
                <span>Give this to your agent</span>
              </p>
              <pre className="prompt-text">{prompt}</pre>
              <div className="window-foot">
                <CopyButton value={prompt} text="Copy prompt" className="btn btn-ink btn-block" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
