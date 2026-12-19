/**
 * Renders made on rendr, for the home page. Files live in public/renders/. Only use work that was made with rendr,
 * and say what it is in the caption.
 *
 * The train video was cut down from the 19 s, 1920x1080 render: H.264 at CRF 27 (and a 1280 wide copy for phones),
 * no sound, fast start. The stills are frames from it: 0 s (the poster, so it matches the video's start), 11 s and 16 s,
 * with smaller copies (JPEG at quality 80) where they're shown small.
 */
export const GPU_RENDERS = [
  {
    title: "Canyon Megastructure",
    poster: "/renders/canyon-poster.jpg",
    desktop: "/renders/canyon-1920.mp4",
    mobile: "/renders/canyon-1280.mp4",
  },
  {
    title: "Golden Hour",
    poster: "/renders/train-poster.jpg",
    desktop: "/renders/train-1920.mp4",
    mobile: "/renders/train-1280.mp4",
  },
] as const;

export const STILLS = {
  /** The train going through, motion-blurred. */
  passing: "/renders/train-passing.jpg",
  /** Across the empty tracks at sunset, after the train has gone. */
  tracks: "/renders/train-tracks.jpg",
  /** The same, 1200 wide. */
  tracksSmall: "/renders/train-tracks-1200.jpg",
  /** The poster, 800 wide. */
  posterSmall: "/renders/train-poster-800.jpg",
} as const;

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
