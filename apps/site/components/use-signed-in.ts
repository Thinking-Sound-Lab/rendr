import { useSyncExternalStore } from "react";

import { looksSignedIn } from "../lib/signed-in.ts";

const never = () => () => {};

/** Whether the visitor looks signed in. No until the page has loaded, since it's built before anyone asks for it. */
export function useSignedIn(): boolean {
  return useSyncExternalStore(never, () => looksSignedIn(document.cookie), () => false);
}
