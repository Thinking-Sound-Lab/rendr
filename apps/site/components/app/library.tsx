"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { openLibrary, setQuery, useQuery } from "../../lib/library-search.ts";
import { Icon } from "../icons";
import { CardGrid, SkillTile } from "./library-card";
import css from "./library.module.css";
import shell from "./shell.module.css";
import { byOutput, countSkills, pickedIn, search, type Output } from "./skills.ts";

/**
 * While the open filters cover the page, on a screen as narrow as library.module.css says, nothing behind them can be reached,
 * by Tab or by a screen reader, and Escape closes them wherever the focus is.
 */
function whileCovering(panel: HTMLElement, close: () => void): () => void {
  const narrow = window.matchMedia("(max-width: 1020px)");
  let behind: Element[] = [];
  const uncover = () => {
    for (const element of behind) element.removeAttribute("inert");
    behind = [];
  };
  const cover = () => {
    uncover();
    if (!narrow.matches) return;
    for (let at: Element = panel; at.parentElement && at !== document.body; at = at.parentElement) {
      behind.push(...[...at.parentElement.children].filter(other => other !== at && !other.hasAttribute("inert")));
    }
    for (const element of behind) element.setAttribute("inert", "");
  };
  const escape = (event: KeyboardEvent) => { if (event.key === "Escape" && narrow.matches) close(); };
  cover();
  narrow.addEventListener("change", cover);
  document.addEventListener("keydown", escape);
  return () => {
    uncover();
    narrow.removeEventListener("change", cover);
    document.removeEventListener("keydown", escape);
  };
}

/**
 * Every skill (skills.ts) as a card, with one filter beside them: what it makes. The header's search box narrows them too, as people
 * type, and an address can pick an output (/skills?output=video). `children` goes between the title and the cards, and `included` is for someone whose plan has the skills.
 */
export function Library({ title, included, children }: { title: string; included?: boolean; children?: ReactNode }) {
  const [picked, setPicked] = useState<readonly Output[]>([]);
  // Until someone presses a button, the filters are open where there's room for them beside the cards (library.module.css).
  const [filters, setFilters] = useState<"open" | "closed">();
  const query = useQuery();
  const opener = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);
  const side = useId();
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    setPicked(pickedIn(window.location.search));
    return openLibrary(window.location.search);
  }, []);
  useEffect(() => {
    if (filters !== "open") return;
    return whileCovering(panel.current!, closeFilters);
  }, [filters]);

  const skills = search({ outputs: picked, query });
  // Each button is hidden by what it does, so the other one takes the focus.
  const openFilters = () => { setFilters("open"); requestAnimationFrame(() => closer.current?.focus()); };
  const closeFilters = () => { setFilters("closed"); requestAnimationFrame(() => opener.current?.focus()); };
  const toggle = (output: Output) => setPicked(now => now.includes(output) ? now.filter(other => other !== output) : [...now, output]);
  const clear = () => {
    setPicked([]);
    setQuery("");
  };

  return (
    <section className={css.library} data-filters={filters} aria-labelledby="page-title">
      {/* On a narrow screen it covers the page: a click beside the filters, or Escape, closes it. */}
      <aside ref={panel} className={css.side} id={side} aria-label="Filters" onClick={event => { if (event.target === event.currentTarget) closeFilters(); }}>
        <div className={css.filters}>
          <div className={css.head}>
            <h2>Filters</h2>
            {picked.length > 0 && <button type="button" className={css.clear} onClick={() => setPicked([])}>Clear</button>}
            <button ref={closer} type="button" className={css.hide} aria-label="Hide filters" onClick={closeFilters}><Icon name="sidebar" size={16} /></button>
          </div>
          <fieldset>
            <legend>By output</legend>
            {byOutput.map(({ id, name, icon, skills: made }) => (
              <label key={id}>
                <input type="checkbox" checked={picked.includes(name)} onChange={() => toggle(name)} />
                <Icon name={icon} size={15} />
                <span>{name}</span>
                <i>{made.length}</i>
              </label>
            ))}
          </fieldset>
          <button type="button" className={`${shell.button} ${shell.primary} ${css.done}`} onClick={closeFilters}>Show {countSkills(skills.length)}</button>
        </div>
      </aside>

      <div className={css.content}>
        <header className={css.top}>
          <div className={css.title}>
            <h1 id="page-title">{title}</h1>
            <p role="status">{countSkills(skills.length)}</p>
          </div>
          <button ref={opener} type="button" className={css.show} aria-expanded={filters === "open"} aria-controls={side} onClick={openFilters}>
            <Icon name="filter" size={15} />Filters{picked.length > 0 && <b>{picked.length}</b>}
          </button>
          <label className={css.search}>
            <span className="visually-hidden">Search skills</span>
            <Icon name="search" size={16} />
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="What do you want to make?" autoComplete="off" />
          </label>
        </header>
        {children}
        {skills.length > 0 ? <CardGrid size="skills">{skills.map(skill => <SkillTile key={skill.page} skill={skill} included={included} />)}</CardGrid> : (
          <div className={css.none}>
            <h2>Nothing matches{query.trim() && ` “${query.trim()}”`}</h2>
            <p>Try fewer words, or another output.</p>
            <button type="button" className={shell.button} onClick={clear}>Show every skill</button>
          </div>
        )}
      </div>
    </section>
  );
}
