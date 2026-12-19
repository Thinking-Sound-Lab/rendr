import type { Metadata } from "next";

import { Block, Panel, PanelRow, Still, Window } from "../../../components/blocks";
import { CopyButton } from "../../../components/copy-button";
import { FilmReel } from "../../../components/film";
import { ProductPage } from "../../../components/product-page";
import { SHORTS } from "../../../components/renders.ts";
import { PAGES } from "../../../lib/pages.ts";
import { shortPrompt } from "../../../lib/prompt.ts";
import { metadataFor, videoNode } from "../../../lib/seo.ts";

export const metadata: Metadata = metadataFor("faceless");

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
    <ProductPage page="faceless" sticker="film" title="Make faceless videos in 3D with AI"
      lede="Give Claude or Codex a topic. It writes the script, animates it in Blender, adds a narrator and music, and hands you a finished video. You never go on camera."
      actions={<><a className="btn btn-ink" href="/dashboard">Get started</a><a className="btn" href="#ideas">Copy a prompt</a></>}
      visual={<FilmReel />}
      service="Faceless videos in 3D" nodes={origin => SHORTS.map(film => videoNode(origin, film))} questions={questions}
      close={{ title: "Make your first faceless 3D video", text: "Start with a 20-second idea and one location. Read the script, approve the estimate, then watch the previews come in." }}>
      <Block id="direct" title="You direct, your agent animates" sticker="board"
        lede="Nothing is hidden behind a single Generate button. You see each step, and you can change it before the next one starts.">
        <div className="panels">
          <PanelRow>
            <Panel title="Start with the words" art={<Window title="The brief">{SHORTS[0].prompt}{"\n\n"}Show me the script and the cost estimate before you spend any credits.</Window>}>
              Your agent drafts a script that fits the running time. Rewrite any line before a scene gets built.
            </Panel>
            <Panel title="See it before it renders" art={<Still tall src={SHORTS[0].poster} alt="A test frame from Behind the Mirror" ink="/art/station.webp" />}>
              Every shot starts as a test frame. Ask for a lower camera, warmer light or a different jacket.
            </Panel>
          </PanelRow>
          <PanelRow flip>
            <Panel title="Sound is included" art={<p className="panel-figure">Narration<br />Music<br />Effects</p>}>
              ElevenLabs narration, music and sound effects come out of your monthly credits. You don’t need your own key.
            </Panel>
            <Panel title="The same cast in every episode" art={<Still tall src={SHORTS[1].poster} alt="Two characters outside a green house, from One Dollar" ink="/art/burst.svg" />}>
              Characters and sets are real 3D models, saved in your project. They don’t change between cuts, and the next video can start from them.
            </Panel>
          </PanelRow>
        </div>
      </Block>

      <Block id="ideas" title="Prompts to start with" sticker="pencil" lede="Copy one into your agent once Rendr is connected, then make it your own.">
        <div className="prompt-grid">
          {ideas.map(([name, idea]) => (
            <div className="sample-line" key={name}>
              <div className="sample-top"><h3>{name}</h3><CopyButton text="Copy prompt" value={shortPrompt(idea)} className="sample-copy" /></div>
              <p>{idea}</p>
            </div>
          ))}
        </div>
      </Block>

      <Block id="youtube-rules" title="What YouTube asks of you" sticker="shield"
        lede="YouTube reviews a channel before it can earn ad money, whether or not there’s a face on it. These are its rules in short."
        action={<a className="btn" href="https://support.google.com/youtube/answer/1311392">Read YouTube’s policy</a>}>
        <ol className="points">{rules.map(([name, text]) => <li key={name}><h3>{name}</h3> <span>{text}</span></li>)}</ol>
      </Block>

      <Block id="budget" title="What a video costs" sticker="coin"
        lede="Plan on about 100 credits for a 30-second Short with audio on an L4 GPU. Your agent estimates your own film before it starts."
        action={<a className="btn btn-ink" href={PAGES.pricing.path}>See plans and rates</a>}>
        <div className="panels">
          <PanelRow>
            <Panel title="Fewer sets">One well-lit room with three camera angles costs less to build and render than three rooms.</Panel>
            <Panel title="Shorter takes">Frames are what you pay for. A 20-second film has a third fewer than a 30-second one.</Panel>
            <Panel title="Notes early">Changing a line in the script is free. Changing it after the render means rendering again.</Panel>
          </PanelRow>
        </div>
      </Block>
    </ProductPage>
  );
}
