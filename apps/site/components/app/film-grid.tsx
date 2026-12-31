"use client";

import { useFilmViewer } from "./film-viewer";
import type { Film } from "./films.ts";
import { CardGrid, FilmTile } from "./library-card";

/** Some of the films, as cards. Clicking one opens it with sound, beside a prompt for one like it, or for the `skill` sold on its own. */
export function FilmGrid({ films, skill = false }: { films: readonly Film[]; skill?: boolean }) {
  const { viewer, open } = useFilmViewer(skill);
  return (
    <>
      <CardGrid size={films.length < 3 ? "large" : undefined}>{films.map(film => <FilmTile key={film.name} film={film} level={3} onOpen={() => open(film)} />)}</CardGrid>
      {viewer}
    </>
  );
}
