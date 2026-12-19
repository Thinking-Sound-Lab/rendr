import type { Metadata } from "next";
import { Mark } from "../../components/mark";
import styles from "./library.module.css";

export const metadata: Metadata = {
  title: "Games | Rendr",
  description: "Play browser games from Rendr. Race through the canyon in Redline Run.",
};

const games = [
  {
    title: "Redline Run",
    href: "/game/redline-run",
    cover: "/game/redline-run.webp",
    description: "Race seven rivals through a desert canyon. Dodge traffic, throw punches and time your nitro.",
    controls: "Keyboard or touch",
  },
];

export default function GamesPage() {
  return (
    <>
      <header className="site-header">
        <div className={styles.bar}>
          <a className="brand" href="/" aria-label="Rendr home">
            <Mark size={40} tone="dark" />
            rendr
          </a>
          <span>Play in your browser. No install needed.</span>
        </div>
      </header>
      <main className={styles.library}>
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
      </main>
    </>
  );
}
