import { useEffect, useState } from "react";

import type { OutputFile } from "../../../shared/api.ts";

/** How often to look for new files while the agent works: renders land as it goes. */
const WHILE_RUNNING_MS = 5_000;

/**
 * Files made in `projectDir` since `since`: read when the chat opens, every few seconds while the agent works,
 * and once more when it finishes. Null until first read.
 */
export function useOutputs(projectDir: string, since: number, running: boolean): OutputFile[] | null {
  const [read, setRead] = useState<{ key: string; files: OutputFile[] } | null>(null);
  const key = `${projectDir}@${since}`;

  useEffect(() => {
    let cancelled = false;
    const look = () =>
      window.rendr.outputs.list(projectDir, since).then(
        (files) => {
          if (!cancelled) setRead({ key: `${projectDir}@${since}`, files });
        },
        () => {},
      );
    void look();
    const timer = running ? setInterval(look, WHILE_RUNNING_MS) : undefined;
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [projectDir, since, running]);

  return read && read.key === key ? read.files : null;
}
