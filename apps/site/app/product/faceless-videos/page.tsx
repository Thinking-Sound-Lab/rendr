import type { Metadata } from "next";

import { FilmGrid } from "../../../components/app/film-grid";
import { film, still } from "../../../components/app/films.ts";
import { Features, Points, Prompts, Shot } from "../../../components/app/page";
import { ProductPage, ProductTop } from "../../../components/app/product-page";
import { ButtonLink, Cards, Part } from "../../../components/app/shell";
import { Icon } from "../../../components/icons";
import { PAGES } from "../../../lib/pages.ts";
import { shortPrompt } from "../../../lib/prompt.ts";
import { metadataFor, videoNode } from "../../../lib/seo.ts";

export const metadata: Metadata = metadataFor("faceless");

/** The films at the top of the page. */
const films = ["dollar-test", "behind-the-mirror", "daily-pizza", "coin-test"].map(film);

const ideas = [
  ["Science", "Explain in 30 seconds why a spinning coin wobbles faster just before it stops."],
  ["History", "Show how a medieval drawbridge is raised, from inside the gatehouse."],
  ["Story", "Tell a 30-second ghost story set in a lighthouse, with a twist in the last shot."],
  ["How things work", "Follow the lever of a toaster down and show what holds the bread in place until it’s done."],
  ["What if", "Show a city street for 30 seconds if gravity were half as strong."],
  ["Space", "Fall into Jupiter one layer of cloud at a time, until the probe stops working."],
] as const;

/** YouTube's channel monetization and AI disclosure policies, in short (support.google.com/youtube/answer/1311392 and 14328491). */
const rules = [
  ["A new idea each time", "Videos made from one template, or the same storyline over and over, can’t earn ad money. Keep the look and change the story."],
  ["Something of your own", "AI tools are fine, but the finished video has to show your creative vision. Choose the topics and rewrite the script until it sounds like you."],
  ["A story that holds together", "Unrelated AI clips stitched together for shock don’t qualify. Start each script with a question and end it with the answer."],
  ["Say so when it looks real", "If an AI-made scene looks realistic, YouTube asks you to disclose it when you upload. A scene that’s clearly unrealistic doesn’t need it."],
] as const;

const questions = [
  { q: "What is a faceless video?", a: "One where the person who made it never appears on screen. Narration, animation or other footage carries the story. With Rendr, that’s 3D animation and a narrator’s voice." },
  { q: "Can a faceless channel make money on YouTube?", a: "Yes, under the same rules as any other channel. To share ad money you need 1,000 subscribers, plus 4,000 watch hours in 12 months or 10 million Shorts views in 90 days, and then YouTube reviews the channel. Rendr can’t promise approval, views or income." },
  { q: "Does Rendr post the videos for me?", a: "No. You get an MP4 and upload it yourself, so you see every video before anyone else does." },
  { q: "What size is the finished video?", a: "A vertical 1080×1920 MP4, the 9:16 shape YouTube Shorts uses. Ask your agent if you want another size or a horizontal cut." },
  { q: "How long can a video be?", a: "YouTube accepts Shorts up to three minutes long. Start with 20 to 30 seconds: it’s quicker to review, and it uses fewer credits. A video twice as long takes roughly twice the credits." },
  { q: "Can I change a shot after I’ve seen it?", a: "Yes. The film is a Blender project, so you can ask for a new camera angle, a different prop or slower timing, and only render that shot again." },
  { q: "Can I use my own script or voice?", a: "You can bring your own script. For narration, pick from the ElevenLabs voices your agent lists, or ask for a film without a narrator." },
];

export default function Page() {
  return (
    <ProductPage page="faceless" top={<ProductTop page="faceless" title="Make faceless videos in 3D with AI"
      lede="Give your agent a topic. It writes the script, animates it in Blender, adds a narrator and music, and hands you a finished video. You never go on camera."
      actions={<><ButtonLink main href="/dashboard">Get started</ButtonLink><ButtonLink href="#ideas">See prompts</ButtonLink></>}
      visual={<FilmGrid films={films} />} note="Made with Rendr. Open one to watch it with sound." />}
      service="Faceless videos in 3D" nodes={origin => films.map(each => videoNode(origin, { ...each, poster: still(each) }))} questions={questions}
      close={{ title: "Make your first faceless 3D video", text: "Start with a 20-second idea and one location. Read the script, approve the estimate, then watch the previews come in." }}>
      <Part id="direct" title="You direct, your agent animates" lede="Nothing is hidden behind a single Generate button. You see each step, and you can change it before the next one starts.">
        <Features items={[
          {
            title: "Start with the words", text: "Your agent drafts a script that fits the running time. Rewrite any line before a scene gets built.",
            art: <p>{film("behind-the-mirror").prompt} Show me the script and the cost estimate before you spend any credits.</p>,
          },
          {
            title: "See it before it renders", text: "Every shot starts as a test frame. Ask for a lower camera, warmer light or a different jacket.",
            art: <Shot name="behind-the-mirror" alt="A test frame from Behind the Mirror" />,
          },
          {
            title: "Sound is included", text: "ElevenLabs narration, music and sound effects come out of your monthly credits. You don’t need your own key.",
            art: <ul>{["Narration", "Music", "Sound effects"].map(sound => <li key={sound}>{sound}<Icon name="done" size={19} /></li>)}</ul>,
          },
          {
            title: "The same cast in every episode", text: "Characters and sets are real 3D models, saved in your project. They don’t change between cuts, and the next video can start from them.",
            art: <Shot name="one-dollar" alt="A man on a trampoline outside a green house, from One Dollar" />,
          },
        ]} />
      </Part>
      <Part id="ideas" title="Prompts to start with" lede="Copy one into your agent once Rendr is connected, then make it your own.">
        <Prompts items={ideas.map(([name, idea]) => ({ name, idea, prompt: shortPrompt(idea) }))} />
      </Part>
      <Part id="youtube-rules" title="What YouTube asks of you" lede="YouTube reviews a channel before it can earn ad money, whether or not there’s a face on it. These are its rules in short."
        action={<ButtonLink href="https://support.google.com/youtube/answer/1311392">Read YouTube’s policy</ButtonLink>}>
        <Points items={rules} />
      </Part>
      <Part id="budget" title="What a video costs" lede="Plan on about 100 credits for a 30-second Short with audio on an L4 GPU. Your agent estimates your own film before it starts."
        action={<ButtonLink href={PAGES.pricing.path}>See plans and rates</ButtonLink>}>
        <Cards items={[
          { title: "Fewer sets", text: "One well-lit room with three camera angles costs less to build and render than three rooms." },
          { title: "Shorter takes", text: "Frames are what you pay for. A 20-second film has a third fewer than a 30-second one." },
          { title: "Notes early", text: "Changing a line in the script is free. Changing it after the render means rendering again." },
        ]} />
      </Part>
    </ProductPage>
  );
}
