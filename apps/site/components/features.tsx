"use client";

import { useState } from "react";
import { CopyButton } from "./copy-button";
import { GPU_RENDERS } from "./renders";

const example = "Use Rendr to check my .blend file and estimate the cost of one preview frame. Wait for approval.";

export function Features() {
  const [render, select] = useState<(typeof GPU_RENDERS)[number]>(GPU_RENDERS[0]);
  return (
    <section className="section" id="product" aria-labelledby="product-title">
      <div className="wrap artist">
        <figure>
          <video key={render.desktop} controls playsInline preload="none" poster={render.poster}
            aria-label={`${render.title}, a Blender scene rendered on Rendr GPU`}>
            <source src={render.desktop} type="video/mp4" media="(min-width: 761px)" />
            <source src={render.mobile} type="video/mp4" />
          </video>
          <figcaption>
            <div className="gpu-examples" role="group" aria-label="Rendered on Rendr GPU">
              {GPU_RENDERS.map(item => (
                <button key={item.desktop} type="button" aria-pressed={item === render} onClick={() => select(item)}>
                  {item.title}
                </button>
              ))}
            </div>
          </figcaption>
        </figure>
        <div>
          <h2 id="product-title">Blender cloud rendering</h2>
          <p>Bring your own .blend file. Preview a frame or render the whole scene on NVIDIA GPUs while you keep working.</p>
          <div className="sample-line">
            <div className="sample-top">
              <strong>Example prompt</strong>
              <CopyButton text="Copy prompt" value={example} className="sample-copy" />
            </div>
            <p>{example}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
