"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { openLibrary, setQuery, useQuery } from "../../lib/library-search.ts";
import { Icon, type IconName } from "../icons";
import { useFilmViewer } from "./film-viewer";
import { CardGrid, FilmTile, SkillTile } from "./library-card";
import css from "./library.module.css";
import shell from "./shell.module.css";
import { countOf, FILTERS, search, SHOWS, SOON, type Category, type FilterId, type Picked, type Show } from "./skills.ts";
import { Tabs } from "./tabs";

const ICONS: Partial<Record<string, IconName>> = { "3D animation": "cube", "Blender rendering": "gpu", "Video editing": "scissors", "Vertical Short": "phone", Widescreen: "screen" };

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/**
 * Every skill and every film made with them (skills.ts), with filters beside them and tabs above. The header's search box
 * narrows them too, as people type. `children` goes between the title and the cards, and `included` is for someone whose plan has the skills.
 */
export function Library({ title, lede, included, children }: { title: string; lede?: ReactNode; included?: boolean; children?: ReactNode }) {
  const [show, setShow] = useState<Show>("All");
  const [picked, setPicked] = useState<Picked>({});
  // Until someone presses a button, the filters are open where there's room for them beside the cards (library.module.css).
  const [filters, setFilters] = useState<"open" | "closed">();
  const query = useQuery();
  const { viewer, open } = useFilmViewer();
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const grid = useId();
  const side = useId();
  useEffect(() => openLibrary(window.location.search), []);

  const items = search({ show, picked, query });
  const skills = items.filter(item => item.skill).length;
  const active = Object.values(picked).reduce((sum, options) => sum + options.length, 0);
  // Each button is hidden by what it does, so the other one takes the focus.
  const openFilters = () => { setFilters("open"); requestAnimationFrame(() => closer.current?.focus()); };
  const closeFilters = () => { setFilters("closed"); requestAnimationFrame(() => opener.current?.focus()); };
  const toggle = (id: FilterId, option: string) => setPicked(now => {
    const options = now[id] ?? [];
    return { ...now, [id]: options.includes(option) ? options.filter(other => other !== option) : [...options, option] };
  });
  const clear = () => {
    setPicked({});
    setShow("All");
    setQuery("");
  };

  return (
    <section className={css.library} data-filters={filters} aria-labelledby="page-title">
      {/* On a narrow screen it covers the page: a click beside the filters, or Escape, closes it. */}
      <aside className={css.side} id={side} aria-label="Filters" onClick={event => { if (event.target === event.currentTarget) closeFilters(); }} onKeyDown={event => { if (event.key === "Escape") closeFilters(); }}>
        <div className={css.filters}>
          <div className={css.head}>
            <h2>Filters</h2>
            {active > 0 && <button type="button" className={css.clear} onClick={() => setPicked({})}>Clear</button>}
            <button ref={closer} type="button" className={css.hide} aria-label="Hide filters" onClick={closeFilters}><Icon name="sidebar" size={16} /></button>
          </div>
          {FILTERS.map(({ id, label, options }) => (
            <fieldset key={id}>
              <legend>{label}</legend>
              {options.map(option => {
                const soon = SOON.includes(option as Category);
                const icon = ICONS[option];
                return (
                  <label key={option} data-soon={soon || undefined}>
                    <input type="checkbox" disabled={soon} checked={picked[id]?.includes(option) ?? false} onChange={() => toggle(id, option)} />
                    {icon && <Icon name={icon} size={15} />}
                    <span>{option}</span>
                    <i>{soon ? "Soon" : countOf(id, option)}</i>
                  </label>
                );
              })}
            </fieldset>
          ))}
          <button type="button" className={`${shell.button} ${shell.primary} ${css.done}`} onClick={closeFilters}>Show {items.length} {items.length === 1 ? "card" : "cards"}</button>
        </div>
      </aside>

      <div className={css.content}>
        <header className={css.top}>
          <div className={css.title}>
            <h1 id="page-title">{title}</h1>
            <p role="status">{[skills > 0 && many(skills, "skill"), items.length > skills && many(items.length - skills, "film")].filter(Boolean).join(", ") || "Nothing found"}</p>
          </div>
          <div className={css.choose}>
            <button ref={opener} type="button" className={css.show} aria-expanded={filters === "open"} aria-controls={side} onClick={openFilters}>
              <Icon name="filter" size={15} />Filters{active > 0 && <b>{active}</b>}
            </button>
            <Tabs label="Show" panel={grid} items={SHOWS.map(id => ({ id, label: id }))} value={show} onChange={setShow} />
          </div>
          {lede && <p className={css.lede}>{lede}</p>}
          <label className={css.search}>
            <span className="visually-hidden">Search skills and films</span>
            <Icon name="search" size={16} />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="What do you want to make?" autoComplete="off" />
          </label>
        </header>
        {children}
        <div id={grid} role="tabpanel" aria-label={show === "All" ? "Skills and films" : show}>
          {items.length > 0 ? (
            <CardGrid>
              {items.map(({ id, skill, film }) => skill ? <SkillTile key={id} skill={skill} included={included} /> : <FilmTile key={id} film={film} onOpen={() => open(film)} />)}
            </CardGrid>
          ) : (
            <div className={css.none}>
              <h2>Nothing matches{query.trim() && ` “${query.trim()}”`}</h2>
              <p>Try fewer words or filters. Your agent can also make things that aren’t shown here.</p>
              <button type="button" className={shell.button} onClick={clear}>Show everything</button>
            </div>
          )}
        </div>
      </div>
      {viewer}
    </section>
  );
}
