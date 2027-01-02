# Motion reference

Numbers come from optical flow and tracking on the original 30 fps example. Re-measure when the user supplies a different reference.

## What makes it feel smooth

- One camera travels through one 3D world. Cards tilt 5 to 25 degrees in yaw and recede along the row. They do not slide in as flat layers.
- Moves last 0.6 to 0.85 s. Speed rises and falls as one hump with its peak near 40 percent. `track()` uses this curve.
- Moves overlap by a few frames. Holds keep gliding at roughly 2 to 4 px per 1/30 s in a 720-wide frame. `track()` spreads the last tenth of each move over three times its length, and `hold()` adds a push that releases into the next move. A plain `push()` accumulates and will crop later shots.
- Motion blur and depth of field are always on. The stage averages 20 to 40 sub-samples per frame. Use `ap` 20 to 30 for wide rows and 50 to 70 for close-ups.
- Render graphics at 60 fps. Keep presenter footage at its native cadence.
- Full-screen presenter shots push in about 5 percent. Split-screen presenter shots stay locked.

## Card vocabulary

- **Dark window** (`dark`): near-black, 34 px corners, hairline light edge. One panel pops 100 to 140 units forward with a white outline and `s` near 1.1.
- **Glass panel** (`glass`): frosted blue with a real blurred backdrop, thin light border, optional light sweep. Use for toggles, counters, checklists and captions.
- **App tile** (`tile`): white or cream superellipse about 54 percent of frame width, visible thicker lower edge, label underneath, light sweep on arrival. Join tiles with a small "+", "or" or arrow.
- **Workflow row**: four cards, numbered glass pills below, thin rising connector line, camera yaw near -24. Title above resolves word by word out of blur on the spoken cue (`title`).
- **Stack**: three dark cards cascade from below, front card lowest and largest.
- **Shorts trio**: one framed center clip with two side clips fanning out from behind it.
- **Chapter**: number 698 px tall on a 1920 frame, bottom at 1093, left edge 124. Label 150 px Inter 500, wiped on from 0.15 to 0.35 s after the cut. Rises 67.5 px with exp(-3.1 t). No sideways drift.

## Stage use

1. Copy `scripts/stage` to `<edit>/motion`, `assets/inter.ttf` to `<edit>/art/inter.ttf`, and the icons you use from `assets/icons` to `<edit>/art`. They are [Lucide](https://lucide.dev) outlines ([license](../assets/icons/LICENSE)); any other SVG drawn with `currentColor` works too.
2. Install `puppeteer-core` in the edit folder (`npm i puppeteer-core`, which brings no browser of its own) or set `PUPPETEER_ROOT`. The stage finds Chrome, Edge, Brave or Chromium by itself. Set `CHROME` or `FFMPEG` if one isn't found.
3. Replace `scenes.js`. World units are pixels of a 1080-wide frame at zoom 1. Keep important content above y = -430 on split panels because the caption strip covers the seam.
4. `node motion/render.mjs still tools 0,60,120` for frames, `video all .5 12 build/prev` for a fast pass, `video all 2 40 build/panels` for 4K. The third line of numbers it prints is how long a frame took: on a computer without a graphics chip, stay at `.5` and few samples.
5. Check the first and last frame of every hold, then run `python motion/flow.py tools` on the fast pass.
