import { preload } from "react-dom";
import { HeroVideo } from "./hero-video";
import { SHORTS } from "./renders";

export function Hero() {
  preload(SHORTS[0].poster, { as: "image", fetchPriority: "high" });
  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="wrap director">
        <div className="director-copy">
          <h1 id="hero-title">Turn an idea<br />into a 3D short.</h1>
          <p className="hero-lede">
            Describe your story to Claude or Codex. Get a 3D animation made in Blender with voiceover and captions.
          </p>
          <div className="hero-actions">
            <a className="btn btn-ink" href="/dashboard">Get started</a>
          </div>
        </div>
        <HeroVideo />
      </div>
    </section>
  );
}
