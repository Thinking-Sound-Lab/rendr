/**
 * Renders made on rendr, for the home page. Files live in public/renders/. Only use work that was made with rendr,
 * and say what it is in the caption.
 *
 * The train video was cut down from the 19 s, 1920x1080 render: H.264 at CRF 27 (and a 1280 wide copy for phones),
 * no sound, fast start. The stills are frames from it: 0 s (the poster, so it matches the video's start), 11 s and 16 s,
 * with smaller copies (JPEG at quality 80) where they're shown small.
 */
export const HERO_VIDEO = {
  sources: [
    { src: "/renders/train-1920.mp4", media: "(min-width: 761px)" },
    { src: "/renders/train-1280.mp4" },
  ],
  poster: "/renders/train-poster.jpg",
  caption: { title: "Golden hour.", text: "A Japanese train station, built and rendered in Blender on rendr." },
} as const;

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
