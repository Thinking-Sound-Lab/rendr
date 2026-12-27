/**
 * Web copies of the captioned Rendr test films. The prompts are examples for making a similar short. `about`, `seconds`
 * and `uploaded` (when its file went up) are what search engines are told about each film (videoNode in lib/seo.ts).
 */
export const SHORTS = [
  {
    title: "Behind the Mirror",
    about: "A woman finds a whole apartment behind her bathroom mirror, in a 30-second 3D mystery with narration.",
    seconds: 30,
    uploaded: "2026-12-16T14:24:02+05:30",
    poster: "/renders/behind-the-mirror.jpg",
    video: "/renders/behind-the-mirror.mp4",
    captions: "/renders/behind-the-mirror.vtt",
    prompt: "Make a 30-second mystery about a woman who finds an apartment behind her bathroom mirror.",
  },
  {
    title: "One Dollar",
    about: "A photographer invents the trampoline by accident while chasing the perfect jump shot.",
    seconds: 30,
    uploaded: "2026-12-16T14:24:02+05:30",
    poster: "/renders/one-dollar.jpg",
    video: "/renders/one-dollar.mp4",
    prompt: "Animate a photographer inventing the trampoline by accident to get the perfect jump shot.",
  },
  {
    title: "The Coin Test",
    about: "A fake coin travels through a vending machine, which shows how it gets rejected.",
    seconds: 18,
    uploaded: "2026-12-16T14:24:02+05:30",
    poster: "/renders/coin-test.jpg",
    video: "/renders/coin-test.mp4",
    prompt: "Follow a fake coin through a vending machine to show how it gets rejected.",
  },
] as const;
