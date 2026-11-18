import { useState } from "react";

import type { SceneCheckResult } from "../../../../shared/api.ts";

type CheckState = { status: "idle" } | { status: "checking" } | { status: "done"; result: SceneCheckResult };

function fileName(path: string): string {
  return path.split("/").pop() ?? path;
}

/** Pick a .blend and see what would break a cloud render, before paying for GPU time. */
export function ScenePanel({ projectDir }: { projectDir: string }) {
  const [scene, setScene] = useState<string | null>(null);
  const [state, setState] = useState<CheckState>({ status: "idle" });

  async function check(path: string) {
    setState({ status: "checking" });
    setState({ status: "done", result: await window.rendr.checkScene(path) });
  }

  async function choose() {
    const path = await window.rendr.chooseScene(projectDir);
    if (!path) return;
    setScene(path);
    await check(path);
  }

  const result = state.status === "done" ? state.result : null;
  return (
    <section className="scene-panel">
      <header>
        <h2>Scene check</h2>
        <p className="hint">Save in Blender first. rendr reads the saved file.</p>
      </header>

      <div className="panel-actions">
        <button type="button" onClick={choose} disabled={state.status === "checking"}>
          {scene ? "Choose another…" : "Choose scene…"}
        </button>
        {scene && (
          <button type="button" onClick={() => check(scene)} disabled={state.status === "checking"}>
            Check again
          </button>
        )}
      </div>

      {scene && <p className="scene-file" title={scene}>{fileName(scene)}</p>}
      {state.status === "checking" && <p className="status">Opening the scene in Blender…</p>}
      {result && !result.ok && <p className="status status-error">{result.error}</p>}
      {result?.ok && (
        <>
          <p className={result.readyToRender ? "status status-ready" : "status status-error"}>
            {result.readyToRender ? "Ready to render" : "Fix the problems marked ✗ before rendering"}
          </p>
          <pre className="scene-summary">{result.summary}</pre>
        </>
      )}
    </section>
  );
}
