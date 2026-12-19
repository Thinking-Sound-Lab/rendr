import type { Metadata } from "next";

import { SitePage } from "../../components/site-page";
import { metadataFor } from "../../lib/seo.ts";
import styles from "./library.module.css";

export const metadata: Metadata = metadataFor("game");

const games = [
  {
    title: "Redline Run",
    href: "/game/redline-run",
    cover: "/game/redline-run.webp",
    description: "Race seven rivals through a desert canyon. Dodge traffic, throw punches and time your nitro.",
    controls: "Keyboard or touch. No install needed.",
  },
];

export default function GamesPage() {
  return (
    <SitePage current="game" className={styles.library}>
      <h1>Games</h1>
      <ul className={styles.shelf}>
        {games.map((game) => (
          <li key={game.href}>
            {/* Only request the game bundle and textures after the player chooses a title. */}
            <a className={styles.game} href={game.href} aria-label={`Play ${game.title}`}>
              <img className={styles.cover} src={game.cover} width={1215} height={900} alt="" />
              <div className={styles.info}>
                <h2>{game.title}</h2>
                <p>{game.description}</p>
                <span className={styles.play}>
                  <svg width="18" height="20" viewBox="0 0 18 20" aria-hidden="true">
                    <path d="M1 1 17 10 1 19Z" fill="currentColor" />
                  </svg>
                  Play now
                </span>
                <span className={styles.controls}>{game.controls}</span>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </SitePage>
  );
}
