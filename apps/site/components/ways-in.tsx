import { CopyButton } from "./copy-button";

const commands = ["rendr blender exec", "rendr blender preview", "rendr render"] as const;

const agents = ["a cloud coding agent", "ChatGPT", "Cursor"] as const;

export function WaysIn() {
  return (
    <section className="ways" id="cli" aria-labelledby="ways-title">
      <h2 id="ways-title">ways in.</h2>
      <div className="ways-grid">
        <div className="panel">
          <h3>cli</h3>
          <p className="note">Build on the CPU. Look at one frame. Render on the GPU.</p>
          <div className="terminal">
            {commands.map((command) => (
              <div className="row" key={command}>
                <span className="prompt">$</span>
                <code>{command}</code>
                <CopyButton value={command} />
              </div>
            ))}
          </div>
        </div>
        <div className="panel">
          <h3>your agents</h3>
          <p className="note">They already have a shell. rendr does not keep their logins.</p>
          <div className="terminal">
            {agents.map((agent) => (
              <div className="row" key={agent}>
                <span className="agent">{agent}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
