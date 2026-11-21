import { useState } from "react";

import type { OutputFile } from "../../../../shared/api.ts";
import { useOutputs } from "../../hooks/useOutputs.ts";
import { readable } from "../../lib/errors.ts";
import { FileIcon, FolderIcon } from "../icons.tsx";

/** Shown before Show more. */
const FIRST = 5;

interface Props {
  projectDir: string;
  /** The chat's start: files changed since then count as its outputs. */
  since: number;
  running: boolean;
}

/** Renders, images, audio and scenes the chat made in its project, newest first; each opens in its app. */
export function OutputsPanel({ projectDir, since, running }: Props) {
  const outputs = useOutputs(projectDir, since, running);
  const [all, setAll] = useState(false);
  const shown = all ? outputs : outputs?.slice(0, FIRST);

  function open(file: OutputFile) {
    window.rendr.outputs.open(projectDir, file.path).catch((error) => alert(readable(error)));
  }

  return (
    <section>
      <h2>Outputs</h2>
      {outputs?.length === 0 && <p className="hint">Renders and files this chat makes show here.</p>}
      {shown?.map((file) => (
        <button key={file.path} type="button" className="panel-row panel-link" onClick={() => open(file)} title={file.path}>
          {file.count ? <FolderIcon /> : <FileIcon />}
          <span className="truncate">{file.path.split("/").pop()}</span>
          {file.count && <span className="row-detail">{file.count} files</span>}
        </button>
      ))}
      {outputs && outputs.length > FIRST && (
        <button type="button" className="text-button show-more" onClick={() => setAll(!all)}>
          {all ? "Show less" : "Show more"}
        </button>
      )}
    </section>
  );
}
