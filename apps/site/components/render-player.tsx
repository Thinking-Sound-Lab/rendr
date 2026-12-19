"use client";

import { useState } from "react";

import { GPU_RENDERS } from "./renders.ts";

/** The Blender scenes rendered on rendr's GPUs, one at a time, with sound off until someone plays one. */
export function RenderPlayer() {
  const [render, select] = useState<(typeof GPU_RENDERS)[number]>(GPU_RENDERS[0]);
  return (
    <figure className="render-player">
      <video key={render.desktop} controls playsInline preload="none" width="1920" height="1080" poster={render.poster}
        aria-label={`${render.title}, a Blender scene rendered on Rendr`}>
        <source src={render.desktop} type="video/mp4" media="(min-width: 761px)" />
        <source src={render.mobile} type="video/mp4" />
      </video>
      <figcaption>
        <div className="gpu-examples" role="group" aria-label="Blender scenes rendered on Rendr">
          {GPU_RENDERS.map(item => (
            <button key={item.desktop} type="button" aria-pressed={item === render} onClick={() => select(item)}>
              {item.title}
            </button>
          ))}
        </div>
      </figcaption>
    </figure>
  );
}
