import { useCallback, useEffect, useState } from "react";

import type { ProviderId, UsageLimits } from "../../../shared/api.ts";

/**
 * The plan's usage limits for `provider`. Read again when the agent finishes a reply (`running` turns
 * false) and on `refresh`; null while unknown or when the agent doesn't report them.
 */
export function useUsage(provider: ProviderId | undefined, account: string | undefined, running: boolean) {
  const [read, setRead] = useState<{ key: string; limits: UsageLimits | null } | null>(null);
  const key = `${provider}/${account}`;
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    if (!provider || running) return;
    let cancelled = false;
    window.rendr.chat.usage(provider, account).then(
      (limits) => {
        if (!cancelled) setRead({ key: `${provider}/${account}`, limits });
      },
      () => {},
    );
    return () => {
      cancelled = true;
    };
  }, [provider, account, running, asked]);

  const refresh = useCallback(() => setAsked((count) => count + 1), []);
  return { usage: read && read.key === key ? read.limits : null, refresh };
}
