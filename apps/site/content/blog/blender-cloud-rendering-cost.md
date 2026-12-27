---
title: What Does Blender Cloud Rendering Cost?
description: The formula for estimating a Blender cloud render, with worked examples for 24 fps animation, and five ways to spend less on GPU time.
date: 2026-12-19
tag: Blender
cover: /blog/render-cost.jpg
coverAlt: The four graphics cards you can render on with Rendr, from the L4 to the RTX PRO 6000
related: /product/blender-cloud-rendering
---

The cost of a cloud render comes down to one thing: how long each frame takes. Once you've timed a few frames, the rest is arithmetic. Here's the formula, with worked examples in Rendr credits as of December 2026. The same method works for any service that charges by the GPU hour.

## The formula

```
frames × seconds per frame ÷ 3600 = GPU hours
GPU hours × hourly rate = cost
```

Then add the time the machine needs to start and load your scene, if the service charges for it. Many do, including Rendr.

## A worked example

Say you have a 30-second animation at 24 frames a second. That's 720 frames. On an L4, which costs 60 credits an hour on Rendr, the rendering alone takes:

| Seconds per frame | GPU hours | Credits on an L4 |
| --- | --- | --- |
| 2 | 0.4 | 24 |
| 5 | 1 | 60 |
| 10 | 2 | 120 |
| 20 | 4 | 240 |

Allow about five minutes more for each machine to start, load the scene and warm up, which is 5 credits on an L4.

How long will your frames take? Before it has timed a scene, Rendr assumes 1 to 5 seconds for a 1080p EEVEE frame and 5 to 30 seconds for Cycles. Those ranges are wide because scenes are so different. That's why timing your own matters.

## Time your frames first

Render a few frames from different parts of the animation, not only the first one. A close-up with glass and depth of field can take many times longer than a wide shot of a wall.

On Rendr, this command renders four frames from across the range on one machine, and later estimates use the result:

```
rendr render scene.blend --test --yes
```

## Does a faster GPU cost more?

Not always. An L40S costs 140 credits an hour on Rendr, 2.3 times as much as an L4. If it renders your scene more than 2.3 times as fast, it's cheaper as well as quicker. If it's only twice as fast, you pay a little extra to finish sooner.

| GPU | Memory | Credits an hour |
| --- | --- | --- |
| L4 | 24 GB | 60 |
| A10G | 24 GB | 75 |
| L40S | 45 GB | 140 |
| RTX PRO 6000 | 96 GB | 255 |

The [pricing page](/pricing) has the current rates and shows which plans include each GPU.

## Do more GPUs cost more?

Barely. Two GPUs finish in about half the time for about the same total, since each one renders half the frames. What you add is another startup.

Take the 10-second frames above. One L4 needs 2 hours, plus 5 minutes to start: 125 credits. Four of them take about 35 minutes each: 140 credits in all. You pay 15 credits more and get the film back an hour and a half sooner.

For a short render, that trade stops making sense. Splitting ten minutes of work four ways means paying for more startup than rendering.

## Five ways to spend less

1. **Cut samples before anything else.** Turn on a denoiser and lower the sample count until you can see the difference, then go back one step. Our guide to [faster Blender renders](/blog/speed-up-blender-renders) covers the settings.
2. **Render at the size people will see.** A 1080p frame has a quarter of the pixels of a 4K one.
3. **Check one still from every shot.** A wrong material costs you one frame that way, not the whole sequence.
4. **Render only what changed.** Keep an image sequence, and redo frames 200 to 260 instead of all 720.
5. **Stop the machine when you stop.** Idle time is billed like any other. Rendr switches an idle GPU off after 15 minutes, but stopping it yourself saves those minutes too.

## What else to compare

Hourly rates don't tell you everything. Before choosing a service, ask:

- Is startup or idle time billed?
- Is there a minimum spend, and do credits expire? On Rendr, unused credits expire each month.
- Are uploads, downloads or storage extra?
- What stops a forgotten machine?
- Which Blender versions does it run?

## Get a real number

Formulas only get you close. For your own scene, [check it and time four frames](/product/blender-cloud-rendering). You'll have a measured estimate before you approve the full render.
