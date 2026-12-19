---
title: How to Speed Up Blender Renders in Cycles
description: Nine Cycles settings that shorten render times, in the order to try them, with what each one does to image quality and GPU memory.
date: 2026-12-19
tag: Blender
cover: /blog/faster-renders.jpg
coverAlt: A motion-blurred train rendered in Blender, over comic speed lines
related: /product/blender-cloud-rendering
---

If a Cycles frame takes a minute, a 30-second animation at 24 frames a second takes 12 hours. Halving the time per frame saves six of them. These are the settings to try, roughly in order of how much they tend to help.

Before you start, render one typical frame and write down the time. Change one setting, render the same frame again and compare the images side by side.

## 1. Render on the GPU

Open Edit → Preferences → System and choose your graphics card under Cycles Render Devices. Then set Device to GPU Compute in the Render properties. It's easy to miss after installing a new Blender version, and nothing else on this list makes up for it.

## 2. Use a noise threshold

With [Noise Threshold](https://docs.blender.org/manual/en/latest/render/cycles/render_settings/sampling.html) on, Cycles stops working on parts of the image that are already clean and keeps going on the noisy parts. The Blender manual suggests values from 0.1 to 0.001. Lower is cleaner and slower. Start at 0.05 for tests and 0.01 for finals.

## 3. Lower the sample count and denoise

A denoiser lets you stop sampling much sooner. Blender has two for final renders: OpenImageDenoise, which the manual says usually gives the best quality, and OptiX, which runs on NVIDIA cards. Give the denoiser the Albedo and Normal passes so it keeps texture and edges.

Halve your max samples, denoise and look closely at hair, fabric and fine text. Keep halving until something breaks, then go back one step.

For animation, check a few frames in motion as well. A still can look clean while the denoised noise shimmers from frame to frame.

## 4. Reduce light bounces

Under [Light Paths](https://docs.blender.org/manual/en/latest/render/cycles/render_settings/light_paths.html), fewer bounces mean faster frames. Open scenes often look the same with a total of 4 to 6. Glass needs more Transmission bounces, or it turns dark. Leaves and other cutout textures need enough Transparent bounces, or they show black edges.

## 5. Turn off caustics you don't need

Caustics are the bright patterns light makes through glass and water. They're slow and noisy. Unless your shot depends on them, switch off Reflective and Refractive under Light Paths → Caustics.

## 6. Keep data between frames

[Persistent Data](https://docs.blender.org/manual/en/latest/render/cycles/render_settings/performance.html), under Performance → Final Render, keeps the scene in memory instead of loading it again for each frame. It helps most when the camera moves through a scene that stays still. It also uses more memory, so watch that if you're close to your card's limit.

## 7. Simplify what the camera can't see

[Simplify](https://docs.blender.org/manual/en/latest/render/cycles/render_settings/simplify.html) caps subdivision, hair and texture size across the whole scene. A texture limit of 2K is often invisible at 1080p. Camera culling can also skip objects outside the view, but check your reflections and shadows afterwards.

## 8. Fit the scene in memory

When a scene doesn't fit on the GPU, a render can slow right down or fail. Reduce texture sizes, use instances (Alt+D) instead of full copies, and lower the subdivision on distant objects. If it's still too big, lower the tile size under Performance → Memory. The default is 2048, and smaller tiles use less memory.

## 9. Render fewer pixels and frames

Work at 50% resolution until the lighting and timing are final. For the final render, ask where the video will be watched. A [3D Short](/blog/make-3d-youtube-shorts-with-ai) plays at 1080×1920, so rendering it in 4K means four times the pixels, and most viewers won't see them.

## Should you switch to EEVEE?

EEVEE is usually much faster than Cycles, and it suits stylized work, motion graphics and most cartoons. Cycles is still the better choice for realistic glass, soft indirect light and product shots. If your scene doesn't rely on those, render one frame in each and compare.

## When settings aren't enough

Sometimes the frame is as fast as it's going to get, and you still have 700 of them. That's when more hardware helps. [Cloud rendering](/product/blender-cloud-rendering) splits the frames across several GPUs, and everything you've just done makes that cheaper too, because you [pay for GPU time](/blog/blender-cloud-rendering-cost).
