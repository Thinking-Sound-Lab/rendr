"use client";

import { useMoving } from "./loop";
import css from "./tiles.module.css";

/** Two rows of drawings (scripts/tiles.ts) that slide past each other. They're decoration. */
export function Tiles() {
  const moving = useMoving();
  return <div className={css.rows} data-still={!moving || undefined} aria-hidden="true"><i /><i /></div>;
}
