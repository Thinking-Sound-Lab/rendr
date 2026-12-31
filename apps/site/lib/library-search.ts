import { useSyncExternalStore } from "react";

/*
 * What's typed in the header's search box, which the library on the same page shows at once. The two are far apart on the page, so
 * they share it here. On a page without the library, the box is a plain form that opens the home page with `?q=`.
 */
let query = "";
/** Whether this page has the library. */
let here = false;
const listeners = new Set<() => void>();

export function setQuery(value: string): void {
  if (value === query) return;
  query = value;
  listeners.forEach(listener => listener());
}

/** The library calls this as it appears: it takes the search its address came with, and gives back what to do as it goes. */
export function openLibrary(address: string): () => void {
  here = true;
  const asked = new URLSearchParams(address).get("q");
  if (asked) setQuery(asked);
  return () => { here = false; };
}

export function libraryIsHere(): boolean {
  return here;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useQuery(): string {
  return useSyncExternalStore(subscribe, () => query, () => "");
}
