import type { Metadata } from "next";

import { VideoSkillPage } from "../../../components/app/video-skill-page";
import { metadataFor } from "../../../lib/seo.ts";

export const metadata: Metadata = metadataFor("cobalt");

export default function Page() {
  return (
    <VideoSkillPage page="cobalt" folder="cobalt-reels" title="Turn a talking-head take into a tutorial reel"
      lede="Film yourself explaining something. Your agent cuts it to your words, puts the demo above you, and adds captions, numbered cards and sound."
      alts={["A blue card with a big number 1 and the words One take", "Three phones above a person’s silhouette, with the caption What comes out"]}
      steps={[
        ["Cut", "Pauses, false starts and repeats go. The cuts land between your words, and your voice stays in sync."],
        ["Motion", "Your screen recording or a 3D card goes above you, timed to what you’re saying. Each chapter gets a numbered card."],
        ["Caption", "White phrases sit on the line between you and the demo, taken from the words you say."],
        ["Look", "You’re framed in the lower half, with a gentle grade that keeps your skin tone."],
        ["Sound", "Your voice is cleaned up and levelled, with quiet effects, and music if you bring some."],
      ]}
      ideas={[
        ["A how-to", "Edit take.mov into a tutorial of about 45 seconds. My screen recording demo.mp4 shows each step, so put it above me."],
        ["Three tips", "Edit tips.mov into a reel with a numbered card for each of my three tips. End on the result."],
        ["From a long talk", "Find the best 60 seconds of talk.mov, show me the words you’d keep, then make it a tutorial reel."],
      ]}
      needs="Python 3, FFmpeg, Node and Chrome, Edge, Brave or Chromium"
      questions={[
        { q: "What does Cobalt Reels make?", a: "A vertical tutorial reel from your own recording: you in the lower half, the demo in the upper half, white captions between them, and blue cards for the chapters." },
        { q: "Do I need a screen recording?", a: "It helps, since the upper half is for showing what you talk about. Without one, your agent makes simple 3D cards from your words." },
      ]}
      service="Talking-head tutorial editing skill for AI agents"
      close="Cobalt Reels comes with the other editing skills, Stickman stories and 3D animation: bought together once, or with any plan." />
  );
}
