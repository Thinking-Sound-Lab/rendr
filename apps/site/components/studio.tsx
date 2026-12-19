"use client";

import { useState } from "react";

import { shortPrompt } from "../lib/prompt.ts";
import { CopyButton } from "./copy-button";
import { Player } from "./film";
import { SHORTS } from "./renders.ts";

/** What the agent works through on a film, in order (the rendr-animation skill's stages). */
const STAGES = ["Script and storyboard", "Narration, music and effects", "3D sets and characters in Blender", "Animation, captions and edit"];

/**
 * The home page's picture of rendr: pick one of the films, read the prompt, watch what it makes. The films are real and
 * the conversation is drawn, which its caption says.
 */
export function Studio({ estimate }: { estimate: string }) {
  const [index, select] = useState(0);
  const film = SHORTS[index]!;
  return (
    <figure className="studio">
      <img className="studio-ink studio-ink-left" src="/art/station.webp" alt="" width="1600" height="900" fetchPriority="low" />
      <img className="studio-ink studio-ink-right" src="/art/canyon.webp" alt="" width="1600" height="900" fetchPriority="low" />
      <div className="window studio-window">
        <p className="window-bar"><i /><i /><i /><span>Your agent, with Rendr connected</span></p>
        <div className="studio-body">
          <div className="studio-films" role="group" aria-label="Shorts made with Rendr">
            <p className="studio-label">Films</p>
            {SHORTS.map((item, at) => (
              <button key={item.video} type="button" aria-pressed={at === index} onClick={() => select(at)}>
                <img src={item.poster} alt="" width="540" height="960" />
                <span><b>{item.title}</b> <small>{item.seconds} s</small></span>
              </button>
            ))}
          </div>
          <div className="studio-chat">
            <div className="bubble">
              <p>{film.prompt}</p>
              <CopyButton key={film.video} text="Copy prompt" value={shortPrompt(film.prompt)} className="sample-copy" />
            </div>
            <ol className="studio-stages">
              {STAGES.map(stage => (
                <li key={stage}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8.4 6.4 12 13 4.6" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
                  {stage}
                </li>
              ))}
            </ol>
            <div className="approval">
              <p><b>Before it renders</b> <span>{estimate}</span></p>
              <span className="approval-stamp" aria-hidden="true">You approve</span>
            </div>
          </div>
          <div className="studio-screen"><Player key={film.video} film={film} /></div>
        </div>
      </div>
      <figcaption>Three films made with Rendr. The conversation is an illustration.</figcaption>
    </figure>
  );
}
