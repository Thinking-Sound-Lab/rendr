import { SHORTS } from "../components/renders.ts";
import { SHARE_SIZE, shareCard } from "../components/share-card";

export const alt = `3D Shorts made with Rendr. Stills from ${SHORTS[0].title} and ${SHORTS[1].title}.`;
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default function Image() {
  return shareCard({ text: "Make 3D videos in Claude, ChatGPT and Cursor", pictures: [SHORTS[0].poster, SHORTS[1].poster] });
}
