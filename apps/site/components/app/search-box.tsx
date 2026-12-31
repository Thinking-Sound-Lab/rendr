"use client";

import { libraryIsHere, setQuery, useQuery } from "../../lib/library-search.ts";
import { Icon } from "../icons";

/** Searches the library: at once where it's on the page, and otherwise by opening it at `action`. */
export function SearchBox({ action, className }: { action: string; className?: string }) {
  const query = useQuery();
  return (
    <form className={className} role="search" action={action} onSubmit={event => { if (libraryIsHere()) event.preventDefault(); }}>
      <input type="search" name="q" value={query} onChange={event => setQuery(event.target.value)} placeholder="What do you want to make?" aria-label="Search skills and films" autoComplete="off" />
      <button type="submit" aria-label="Search"><Icon name="search" size={16} /></button>
    </form>
  );
}
