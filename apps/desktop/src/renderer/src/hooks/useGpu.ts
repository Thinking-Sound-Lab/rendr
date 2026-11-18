import { useCallback, useEffect, useState } from "react";

import type { GpuResult, GpuStatus } from "../../../shared/api.ts";
import { readable } from "../lib/errors.ts";

/** Check often while the machine is changing state, rarely otherwise: each check is an AWS request. */
const CHANGING_POLL_MS = 4000;
const STEADY_POLL_MS = 30_000;

export interface Gpu {
  status: GpuStatus | null;
  /** Why the last request failed, e.g. an expired AWS sign-in. */
  error: string | null;
  /** A start or stop request is on its way. */
  sending: boolean;
  start(): void;
  stop(): void;
  refresh(): void;
}

/** The cloud GPU machine's status, kept fresh, with start and stop. */
export function useGpu(): Gpu {
  const [status, setStatus] = useState<GpuStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const apply = useCallback((result: GpuResult) => {
    if (result.ok) {
      setStatus(result.status);
      setError(null);
    } else {
      setError(result.error);
    }
  }, []);

  const request = useCallback(
    (call: () => Promise<GpuResult>) =>
      call().then(apply, (failure: unknown) => setError(readable(failure))),
    [apply],
  );

  const refresh = useCallback(() => void request(window.rendr.gpu.status), [request]);

  const change = useCallback(
    (call: () => Promise<GpuResult>) => {
      setSending(true);
      void request(call).finally(() => setSending(false));
    },
    [request],
  );

  const changing = status?.state === "starting" || status?.state === "stopping";
  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, changing ? CHANGING_POLL_MS : STEADY_POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, changing]);

  return {
    status,
    error,
    sending,
    start: () => change(window.rendr.gpu.start),
    stop: () => change(window.rendr.gpu.stop),
    refresh,
  };
}
