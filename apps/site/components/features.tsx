import type { ReactNode } from "react";
import { Shot } from "./shots";

function Feature({
  flip = false,
  title,
  children,
  shot,
}: {
  flip?: boolean;
  title: string;
  children: ReactNode;
  shot: "exec" | "preview" | "jobs" | "account" | "farm";
}) {
  return (
    <article className={flip ? "feature flip" : "feature"}>
      <div className="still">
        <Shot id={shot} kind={shot} />
      </div>
      <div className="copy">
        <h2>{title}</h2>
        <p>{children}</p>
      </div>
    </article>
  );
}

export function Features() {
  return (
    <section className="features" id="product" aria-label="What rendr does">
      <Feature shot="exec" title="no blender of its own.">
        <code>rendr project init</code> starts the scene in your account. <code>rendr project exec</code> runs Python inside headless Blender on the project's GPU machine, which stays on between steps. The .blend lives in your S3.
      </Feature>
      <Feature shot="preview" flip title="one frame comes back.">
        <code>rendr project preview</code> returns a single frame, rendered on the GPU. The agent looks, changes the scene, and asks again.
      </Feature>
      <Feature shot="jobs" title="one image. three jobs.">
        The same GPU and the same machine image do three jobs. <code>rendr render</code> renders the scene, <code>rendr model run</code> runs an open-source model, and <code>rendr lora train</code> trains a LoRA. A project builds, previews and renders on one GPU machine, so nothing boots twice.
      </Feature>
      <Feature shot="account" flip title="it deletes itself.">
        A cloud coding agent, ChatGPT, or Cursor drives the CLI. The machine, the bucket, and the bill stay in your AWS account, and the machine deletes itself when the job ends.
      </Feature>
      <Feature shot="farm" title="a farm only renders.">
        A farm renders a finished file you upload. rendr is the computer the agent builds on, then renders on, then trains on.
      </Feature>
    </section>
  );
}
