import { useEffect, useRef } from "react";

import { toSavedChat, type Thread } from "../state/chat.ts";

/**
 * Saves each chat used in this launch, a moment after it stops changing: a streaming reply changes it
 * many times a second. Chats loaded from disk and not touched since are already saved.
 */
export function useSaveChats(threads: Record<string, Thread>): void {
  const saved = useRef(new Map<string, Thread>());

  useEffect(() => {
    const timer = setTimeout(() => {
      for (const thread of Object.values(threads)) {
        if (!thread.connected || thread.items.length === 0 || saved.current.get(thread.id) === thread) continue;
        saved.current.set(thread.id, thread);
        window.rendr.history.save(toSavedChat(thread)).catch(() => saved.current.delete(thread.id));
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [threads]);
}
