import type { Metadata } from "next";

import { VideoSkillPage } from "../../../components/app/video-skill-page";
import { metadataFor } from "../../../lib/seo.ts";

export const metadata: Metadata = metadataFor("crimson");

export default function Page() {
  return (
    <VideoSkillPage page="crimson" folder="crimson-studio-reels" title="A dark studio look for your talking-head videos"
      lede="Film yourself anywhere. Your agent darkens the room, opens with a fast pull back from your face, and sets your best lines in big white and red type."
      alts={["Red raised numbers on a white background: cut to 38 seconds", "A clipboard with three ticks over the words Just three steps"]}
      steps={[
        ["Find the cut", "Your agent times every word, keeps your strongest line for the opening and takes out the rest."],
        ["Set the room", "Your room goes dark and your skin stays warm. With a cut-out model on your computer, a studio can go behind you instead."],
        ["Open fast", "The first shot starts close and pulls back in under a second."],
        ["Add type and proof", "Your key words come up in white, script and red as you say them, with your screenshots and numbers between the shots."],
        ["Mix and check", "Your voice, effects and music are mixed at one level, and the finished file is checked from start to end."],
      ]}
      ideas={[
        ["An opinion", "Edit take.mov with the fast opening, and set my strongest line in big type."],
        ["A number", "Edit take.mov, and show the number I mention in red on the word I say it."],
        ["With proof", "Edit take.mov, and show proof.png full screen while I talk about it."],
      ]}
      needs="Python 3 and FFmpeg"
      questions={[
        { q: "What does Crimson Studio Reels make?", a: "A vertical reel from your own recording, with a dark portrait look, a fast opening, white and script captions, and red numbers and cards between the shots." },
        { q: "Can it put a studio behind me?", a: "Yes, if your computer has a model that cuts people out of video, which isn’t part of the skill. Without one, it darkens your own room. Your agent tells you which it used." },
      ]}
      service="Studio-look talking-head editing skill for AI agents"
      close="Crimson Studio Reels comes with the other editing skills, Stickman stories and 3D animation: bought together once, or with any plan." />
  );
}
