import type { Metadata } from "next";

import { VideoSkillPage } from "../../../components/app/video-skill-page";
import { metadataFor } from "../../../lib/seo.ts";

export const metadata: Metadata = metadataFor("cutalike");

export default function Page() {
  return (
    <VideoSkillPage page="cutalike" folder="cutalike" use="Cut your talking-head video like a reel you like."
      about="Give your agent your video and a reel whose editing you admire. It measures how that reel is cut, then edits yours the same way, in your own words."
      makes="Vertical and square MP4" goodFor={["Matching a reel you like", "Trying a new style", "Reels and square posts"]}
      steps={[
        ["Study the reel", "Your agent goes through it frame by frame: shot lengths, framing, moves, type, loudness and where the music comes in."],
        ["Choose your lines", "It writes down what you say, with a time for each word, and picks lines that fit the same shape."],
        ["Build the shots", "Your face, screen recordings and titles go where the reel has its own, with the same moves."],
        ["Mix the sound", "Your voice, effects and your own music are mixed for a phone’s speaker."],
        ["Check both files", "The vertical and square files are checked for frozen frames, cut-off words and titles that leave too soon."],
      ]}
      ideas={[
        ["Match a reel", "Edit take.mov in the style of reference.mp4. Keep my words, and leave the music out."],
        ["With my demo", "Edit take.mov like reference.mp4, and use my screen recording demo.mp4 where it shows its product."],
        ["Study first", "Study reference.mp4 and tell me how it’s cut before you touch my footage."],
      ]}
      needs="Python 3, FFmpeg, Node 22 and Chrome, Edge, Brave or Chromium"
      questions={[
        { q: "What does Cutalike copy?", a: "How a reel is edited: its framing, pace, type, moves and loudness. The footage, words, face and music in your reel are your own." },
        { q: "Can I use the song from the other reel?", a: "Not from the reel itself, since it belongs to someone else. Bring music you have the rights to, or leave it out and add a song in the app when you post." },
        { q: "Which languages does it understand?", a: "English, Hindi mixed with English, and most others. It writes down your words on your own computer, with a free speech model it downloads once." },
      ]}
      service="Reel style matching skill for AI agents"
      close="Cutalike comes with the other editing skills, Stickman stories and 3D animation: bought together once, or with any plan." />
  );
}
