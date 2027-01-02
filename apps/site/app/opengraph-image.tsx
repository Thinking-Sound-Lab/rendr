import { SHARE_SIZE, shareCard } from "../components/share-card";

export const alt = "A stickman story and an edited talking-head reel, made with Rendr’s skills.";
export const size = SHARE_SIZE;
export const contentType = "image/png";

export default function Image() {
  return shareCard({ text: "Agent skills for stickman, 3D and video editing", pictures: ["/renders/stickman.jpg", "/renders/crimson-studio-reels.jpg"] });
}
