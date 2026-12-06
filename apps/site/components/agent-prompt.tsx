import { CopyButton } from "./copy-button";

const points = [
  ["It sets itself up.", "It installs the rendr command and signs it in through your browser."],
  ["It asks first.", "It says what a step will start and waits for your OK before a GPU comes on."],
  ["It switches off.", "Machines turn off when your agent is done, or after 15 idle minutes."],
] as const;

export function AgentPrompt({ prompt, origin }: { prompt: string; origin: string }) {
  return (
    <section className="section" id="start" aria-labelledby="start-title">
      <div className="handoff">
        <div className="handoff-copy">
          <h2 id="start-title">Hand it to your agent.</h2>
          <ul className="points">
            {points.map(([lead, rest]) => (
              <li key={lead}>
                <b>{lead}</b> {rest}
              </li>
            ))}
          </ul>
          <p className="by-hand">
            Or install it yourself: <code>curl -fsSL {origin}/install | sh</code>
          </p>
        </div>
        <div className="prompt-frame">
          <div className="prompt-panel">
            <p className="prompt-title">Give this to your agent</p>
            <pre className="prompt-text">
              <span className="prompt-dollar" aria-hidden="true">
                ${" "}
              </span>
              {prompt}
            </pre>
            <CopyButton value={prompt} text="Copy prompt" className="pill pill-light pill-block" />
          </div>
        </div>
      </div>
    </section>
  );
}
