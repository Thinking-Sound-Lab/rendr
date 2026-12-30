---
title: Make a Cinematic Spaceship Video With AI and Blender
description: Build and film an original spaceship in Blender with an AI agent. Follow 13 steps with copyable prompts, seven shot breakdowns and a downloadable PDF.
date: 2026-12-30
tag: Blender
cover: /blog/cinematic-spaceship.jpg
coverAlt: The grey and red Kestrel cargo ship flying above the blue curve of Earth
related: /product/3d-animation-skill
layout: guide
---

![The Kestrel progresses from coloured blocks through clean shapes, details and a checker pattern to worn metal](hero.jpg "One ship in five stages, from simple blocks to paint.")

We built the Kestrel, an 84.5-metre cargo ship, and filmed it in orbit above Earth. In this guide you’ll make your own spaceship with an AI agent and Blender. The agent writes the scripts and builds the ship. You choose the design, look at each result and say what to fix.

[Get the 22-page guide (PDF, 2.9 MB)](/blog/cinematic-spaceship-video-with-ai-and-blender/Cinematic-Spaceship-Video-Guide.pdf)

**Key Takeaways**

- Start with reference pictures and a plan. Build, paint and light the ship before you plan the shots.
- Copy the prompt in each step and change it for your own ship.
- Compare your result with our picture or clip before you go to the next step.
- Check the camera moves in a rough cut, then add sound and render the final frames.

![The Kestrel flying above Earth in seven shots](film.mp4 "The finished 23-second film has seven shots and 552 frames. It’s silent. Step 11 shows how to add sound.")

## What Do You Need?

You need four tools. You don’t need to know how to use Blender.

| Tool | What it does | Cost |
| --- | --- | --- |
| An AI agent that can run commands, such as Claude or Codex | Writes the scripts and runs Blender | Paid plan or usage |
| An AI image tool | Makes the pictures and textures | Depends on the tool |
| Blender | Builds and films the ship | Free |
| FFmpeg | Joins the frames and the sound | Free |

### The 13 Steps

1. [Set Up Your Tools](#step-1-set-up-your-tools)
2. [Design Your Ship](#step-2-design-your-ship)
3. [Write the Plan](#step-3-write-the-plan)
4. [Build the Ship From Simple Blocks](#step-4-build-the-ship-from-simple-blocks)
5. [Add the Real Shapes and Details](#step-5-add-the-real-shapes-and-details)
6. [Add Paint and Dirt](#step-6-add-paint-and-dirt)
7. [Light the Scene](#step-7-light-the-scene)
8. [Plan the Shots](#step-8-plan-the-shots)
9. [Make a Rough Video](#step-9-make-a-rough-video)
10. [Check It and Fix It](#step-10-check-it-and-fix-it)
11. [Add a Voice and Music](#step-11-add-a-voice-and-music)
12. [Render the Final Frames](#step-12-render-the-final-frames)
13. [Put It All Together](#step-13-put-it-all-together)

## Step 1. Set Up Your Tools

1. Install [Blender](https://www.blender.org/download/) and [FFmpeg](https://ffmpeg.org/download.html).
2. Make a new empty folder for your video.
3. Open your AI agent in that folder and paste this prompt.

```prompt
I want to make a short cinematic video of a spaceship. You write the Blender Python scripts and run Blender in the background. I look at the pictures and tell you what to change.

First check that Blender, Python 3 and FFmpeg work on this computer. Tell me what is missing, and ask before you install anything.

Then make these folders: refs, blend, scripts, textures, renders, reviews. Render one test picture of a cube at 1920x804 and show it to me.
```

![A plain grey cube rendered in Blender](cube.jpg "This test render confirms your agent can run Blender.")

## Step 2. Design Your Ship

Your agent needs pictures to follow. Make them with any AI image tool.

- **One main picture.** It shows the colours, the dirt and the mood.
- **One model sheet.** It shows the ship from the top, side, front and back. The agent copies the shape from this one.

These are the prompts we used. Change the name and the “Ship design” part to describe your own ship. Don’t copy a ship from a film or a game.

```prompt Main picture
Cinematic photoreal concept art of an original sci-fi cargo freighter called the "Kestrel-class hauler", three-quarter front view from slightly above, flying in low Earth orbit above the curved blue horizon with a thin atmospheric glow and black starfield. Ship design: long arrowhead-shaped main hull with a raised central dorsal spine, a small rounded bubble-canopy cockpit centered at the nose on a short neck, two boxy cylindrical cargo pods mounted on short angled pylons on either side of the rear hull, three large round thruster nozzles at the stern glowing soft blue, a thin glowing blue light strip along the underside, a compact twin-barrel dorsal turret mid-hull, a tall thin sensor mast behind the cockpit. Surface: worn light-grey metal plating with many rectangular panels, recessed seams, vents, pipe runs, hatches and greeble details, faded oxide-red paint patches, carbon scorch streaks, grime and edge wear, a used industrial workhorse look. Hard sunlight from the left, cool Earth bounce light from below, crisp rim light, physically based materials, highly detailed, studio-quality model photography, 8K
```

```prompt Model sheet
Technical orthographic model sheet of an original sci-fi cargo freighter, the "Kestrel-class hauler", on a plain light-grey background, flat even lighting, no perspective, no shadows. Four views laid out in a grid at the same scale: TOP view, LEFT SIDE view, FRONT view, REAR view. Ship design: long arrowhead-shaped main hull with a raised central dorsal spine, a small rounded bubble-canopy cockpit centered at the nose on a short neck, two cylindrical cargo pods on short angled pylons on either side of the rear hull, three large round thruster nozzles at the stern, a thin light strip along the underside, a compact twin-barrel dorsal turret mid-hull, a thin sensor mast behind the cockpit, landing-gear bay doors underneath. Clean silhouettes, clear panel lines, symmetrical, light-grey hull with faded red accent panels, industrial design reference sheet, high resolution
```

```prompt Underside
Orthographic bottom view of the same original sci-fi freighter, the "Kestrel-class hauler", flat lighting, plain grey background, showing the underside: three closed landing-gear bay doors, a central cargo ramp hatch, a thin glowing blue light strip running along the belly, heat-exchanger vents, pipe runs and greeble panels, the undersides of the two side cargo pods and their pylons, the stern thrusters visible at the rear edge, light-grey weathered plating with soot streaks, technical reference style, high resolution
```

```prompt Close-ups
Close-up photoreal detail study sheet of an original sci-fi freighter, six panels: the bubble cockpit canopy with framed glass, the twin-barrel dorsal turret, one stern thruster nozzle with blue glow, a cargo pod with its mounting pylon, a sensor mast with antenna dishes, and a section of hull plating with vents, rivets, pipes and hatches. Weathered light-grey metal, faded oxide-red paint, scorch marks, grime, neutral studio lighting, high detail
```

![AI picture of the ship above Earth](ref_hero.jpg)
![Model sheet with four views](ref_sheet.jpg)

![Six close-ups of ship parts](ref_detail.jpg)
![The underside of the ship](ref_under.jpg "Four pictures for the agent to follow. Save yours in the refs folder.")

## Step 3. Write the Plan

Ask your agent to write one plan for the whole project. Have it read the plan before each step so the ship stays the same from start to end.

```prompt
Look at the images in the refs folder. Write BRIEF.md, the plan for this whole project. Include:

- What we are making, and a list of shapes to avoid so the ship stays original.
- The real size in metres, and which way the nose points.
- Which picture to trust when two of them disagree.
- Every part of the ship as its own named object, with its size and position. Build it like a construction kit. Never join the ship into one mesh.
- The colours, materials and light we want.
- These stages, each with a clear test for "done": simple blocks, main shapes, details, UVs, materials, textures, light, cameras and rough video, final render.

Save a new .blend file for every stage and never write over an old one. Keep a log in STATUS.md. Show me the plan before you build anything.
```

| Part | Shape | Size |
| --- | --- | --- |
| Main hull | Long arrowhead | 33.6 m wide |
| Cockpit | Round glass bubble | About 6 m wide |
| Engines | Three round nozzles | 6.8 m across each |
| Cargo pods | Two long cylinders | About 19 m long, 8 m across |
| Whole ship | All parts together | 84.5 m long |

*These dimensions come from our plan for the Kestrel.*

## Step 4. Build the Ship From Simple Blocks

Start with plain blocks and get the size and shape right. Changes are quick now and slow later.

```prompt
Do the simple blocks stage from BRIEF.md. Put the top and side drawings in the scene at the right scale. Build every part from simple shapes, each as its own named object, and give each group of parts its own colour.

Then draw the outline of the 3D ship over the top drawing and the side drawing, and show me both. Fix any part that is more than half a metre off.
```

![The ship made from simple coloured blocks](blockout.jpg)
![The outline of the blocks over the side drawing](trace_side.jpg "The block ship, and its outline on top of our drawing.")

## Step 5. Add the Real Shapes and Details

Clean up the big shapes first. Then add small parts, such as panels, vents, pipes and window frames. Small parts make the ship look big.

```prompt Main shapes
Do the main shapes stage. Turn each block into a clean, hard-edged shape with small bevels, so that the edges catch light. Keep the same outline. Show me the whole ship and a close-up of each part.
```

```prompt Details
Do the details stage. Make a small kit of vents, pipes, hatches and boxes, and place copies of them on the ship. Put more detail in the side trenches and around the engines, and leave some areas calm.

Check for parts that float, poke through the hull, or show their inside. Show me close-ups of the cockpit, the turret and a side trench.
```

![The parts of the ship flying together](assemble-loop.mp4 "Every part is its own object, so the ship goes together like a kit.")

![Close-up of the cockpit](cockpit.jpg)
![Close-up of the turret](turret.jpg)
![Close-up of the side trench](trench.jpg)

## Step 6. Add Paint and Dirt

First, your agent lays the surface of the ship out flat, so that pictures can go on it. This is called a UV map. It checks the map with coloured squares. The squares should all be about the same size.

```prompt UV map
Do the UV stage. Unwrap every part so that textures have the same scale all over the ship. Cover it with a checker pattern and show me the whole ship. Fix any place where the squares stretch or change size.
```

Next, make the textures with your image tool. We used seven. Save them in the textures folder.

```prompt hull_plating.png
Seamless tileable top-down texture of spaceship hull plating, light warm grey painted metal panels of varied rectangular sizes in an irregular industrial layout, thin recessed panel seams, small rivets along some seams, a few small square access hatches, subtle tonal variation between panels, completely flat even lighting, no shadows, no perspective, no text, no logos, photoreal, 4K
```

```prompt grime_mask.png
Seamless tileable grayscale grunge texture for weathering a spaceship, black background with white dirt streaks running in one direction, soot smudges, scratches, chipped edge wear and dust buildup, high contrast, flat, no perspective, no text, 4K
```

```prompt red_paint_chips.png
Seamless tileable texture of faded oxide-red paint (#A8473F) on light grey metal, paint heavily chipped and peeling at the edges revealing bare grey metal underneath, sun-faded, fine scratches, flat even lighting, no perspective, no text, 4K
```

```prompt hazard_decals.png
Decal sheet on a pure white background: several separate yellow-and-black diagonal hazard stripe strips of different lengths, a few worn stencil-style abstract warning symbols (arrows, circles, triangles, chevrons) in black and yellow, slightly weathered and scratched, flat orthographic, evenly spaced with gaps between items, no readable words or letters, no logos, 4K
```

```prompt scorch_streaks.png
Seamless tileable grayscale texture of carbon scorch streaks and heat discoloration, soft black soot streaks fading in one direction on a white background, like engine exhaust burn marks on metal, flat, no perspective, no text, 4K
```

```prompt earth_backplate.png
Photoreal view of Earth from low orbit, the planet's curved horizon across the lower third of the frame, thin glowing blue atmosphere along the limb, soft sunrise glow at the left edge of the horizon, white cloud systems over deep blue ocean, pure black starless space above the horizon, no spacecraft, no text, 8K, ultra wide
```

```prompt starfield.png
Equirectangular 360-degree panorama of deep space, pure black background with thousands of small sharp white and faintly blue-white stars of varied brightness, a very faint subtle Milky Way band, no planets, no nebula colours, no text, 2:1 aspect ratio, 8K
```

![Grey hull panels with fine seams and rivets](tex_hull_plating.jpg)
![White dirt streaks on a black mask](tex_grime_mask.jpg)
![Worn red paint with chips along the edges](tex_red_paint_chips.jpg)
![Black and yellow warning stripes and symbols](tex_hazard_decals.jpg)

![Dark streaks of engine soot](tex_scorch_streaks.jpg)
![Sunlight on the blue edge of Earth](tex_earth_backplate.jpg)
![A panorama of stars against black space](tex_starfield.jpg)

Then ask your agent to paint the ship.

```prompt Paint
Do the materials and textures stages with the images in the textures folder.

Light grey painted metal for the hull, faded red for some panels, dark steel for the engines. Use hull_plating only for fine detail, and don't let it fight the panels we modelled. Put dirt in the seams, bare metal on worn edges, and burn marks that run back from the engines. Make the warning marks separate decals.

Then check for repeating patterns, and show me the whole ship and two close-ups in plain light.
```

![The ship covered in coloured squares](uv.jpg)
![The ship with worn grey and red paint](paint.jpg "The same ship before and after paint.")

## Step 7. Light the Scene

Use three lights, so that the dark side of the ship doesn’t turn black.

- **Sun.** Bright and hard, from one side.
- **Light from Earth.** Soft and blue, from below.
- **Edge light.** A thin bright line from behind.

```prompt
Do the lighting stage. Put the ship in orbit above a large Earth sphere that uses earth_backplate.png, with a thin blue layer of air at the edge. Make sharp stars in Blender and use starfield.png only as a faint glow.

Add a hard sun, a soft blue light from the Earth below, and a thin rim light from behind. Make the engines glow blue.

Show me the ship from the front and the back. The top, side and back of the hull must have clearly different brightness, the sky must stay black, and no white area should lose its detail.
```

![The finished ship from the front](lit_hero.jpg)
![The finished ship from the back](lit_rear.jpg "The ship in its final light.")

## Step 8. Plan the Shots

Our first version had only three slow shots, and most of them showed just a piece of the ship. So we planned it again with two rules.

- **Show the whole ship.** It must be in view for at least 65% of the video. Ours reached 83%.
- **Give the camera something to follow.** A chase, a fast turn and a little shake make a single ship feel fast.

![Nine frames of the first version, mostly dark close-ups](plan_old.jpg)
![Nine frames of the final version, mostly the whole ship](plan_new.jpg "Nine frames from each version. The second one shows much more of the ship.")

```prompt
Plan a video of about 23 seconds that shows off this ship. 24 frames a second, 1920x804. Only the ship, the Earth, the stars and the sun. No other ships, no weapons fire, no explosions.

Move the camera as if we were filming a space battle: a chase with a long lens, a whip pan after a close pass, a hard turn, small hand-held movement, and a short shake when the ship passes or boosts.

Rules:
- The whole ship is visible for at least 65% of the film. Close shots last 2.5 seconds or less.
- The ship always flies towards the left of the screen.
- No shot copies a famous film.

Give me a table with the time, lens, camera move and ship move for each shot.
```

### The Seven Shots

![Opening view](shot1-loop.mp4 "1. Opening view. 0 to 3.5 s, 35 mm lens. Slow push in. We see the whole ship.")

![Close pass](shot2-loop.mp4 "2. Close pass. 3.5 to 6.5 s, 32 mm lens. The ship rushes past. The camera turns fast to follow it.")

![Long chase](shot3-loop.mp4 "3. Long chase. 6.5 to 9.5 s, 120 mm lens. From far behind. The ship swings left and right.")

![Hard turn](shot4-loop.mp4 "4. Hard turn. 9.5 to 13 s, 50 mm lens. The ship rolls, dives and fires its engines.")

![Deck view](shot5-loop.mp4 "5. Deck view. 13 to 15.3 s, 24 mm lens. Low over the hull. The turret turns quickly.")

![Full circle](shot6-loop.mp4 "6. Full circle. 15.3 to 19.3 s, 50 mm lens. The camera moves around the ship, from front to back.")

![Goodbye](shot7-loop.mp4 "7. Goodbye. 19.3 to 23 s, 85 mm lens. The camera stays still. The ship flies away.")

*For a vertical Short, ask for 1080x1920 in this step. Don’t crop the video at the end.*

## Step 9. Make a Rough Video

Make a small, quick version of the whole video first. It shows you the movement in minutes. The final frames take much longer, so fix everything here.

```prompt
Build the shot plan. Use one camera per shot and hard cuts between them.

Render the whole film with EEVEE at 960x402 and join it into preview.mp4. Also make a sheet with every 16th frame, and one full-quality still from each shot. Don't start the final render until I say the preview is approved.
```

![One shot in plain grey, as a rough video and as the final video](three-loop.mp4 "One shot in plain grey, as a rough video, and in the final video. The movement is the same.")

## Step 10. Check It and Fix It

Use a second agent to check the work of the first one. In our project, five of the first eight stages failed their first check.

1. Paste this prompt.
2. Watch the rough video yourself, once at normal speed and once slowly.
3. Give your agent one clear note at a time, such as “the ship is cut off at 21 seconds.”

```prompt
Start a separate reviewer agent for the work you just finished. It must read BRIEF.md, open the files and look at the pictures itself. It must not change anything or trust your report.

Ask it to check: Is the whole ship visible often enough? Are there jumps, flicker or single bad frames? Does the ship always fly the same way? Does the camera get too close? Is any part of the ship cut off by mistake? Do the engine boosts really show in the picture?

It writes a list with frame numbers, split into "must fix" and "nice to fix". Then you fix the list and show me before and after.
```

![Four frames of the chase before and after the fix](fix_chase.jpg "The chase shot. Before, the ship stayed in one place. After, it swings across the picture.")

| Problem we found | How we fixed it |
| --- | --- |
| The engines never got brighter. | A setting was stuck at 100%. We raised the limit. |
| The ship stayed in one place during the chase. | We let the camera follow more loosely. |
| Nobody could see the dive. | The camera now follows only half of it. |
| The engine glow was cut off in the last shot. | We turned the camera a little. |

## Step 11. Add a Voice and Music

Add sound when you are happy with the rough video. First, write down what we hear in each shot. This is a plan that fits our video.

| Shot | Voice | Music and effects |
| --- | --- | --- |
| 1. Opening view | This is the Kestrel. An old cargo ship. | Low, quiet music |
| 2. Close pass | No voice | Big hit, the ship flies past |
| 3. Long chase / 4. Hard turn | She is eighty-four metres long, and she still turns like a fighter. | Fast drums, then an engine boost |
| 5. Deck view | One turret. Three engines. No spare parts. | Thin music, the turret motor |
| 6. Full circle | Every scratch on her hull is a delivery that made it. | Wide, proud music |
| 7. Goodbye | And she has one more to make. | Engine boost, one long low note |

*This is an example plan. The clips in this guide have no sound.*

Then choose one of these two ways to make the sound.

### Option 1. Make It Yourself

1. Record your voice on your phone in a quiet room. Save it as voice.wav.
2. Pick one music track and a few effects from a free library, such as Mixkit or the YouTube Audio Library. Check the licence of each one.
3. Save the music as music.mp3 and put the effects in a folder called sfx.
4. Paste this prompt.

```prompt
My voiceover is voice.wav, my music is music.mp3 and my effects are in the sfx folder. The approved picture is preview.mp4.

Remove hum from the voice but keep it natural. Place each line in its shot. Put each effect on the exact frame where it happens. Cut the music so that it gets bigger at the close pass and at the engine boost, and calm on the deck shot.

The voice must always be the easiest thing to hear. Set the loudness to -14 LUFS with peaks under -1 dB. Save sound.wav and a preview with sound.
```

### Option 2. Make It With Rendr

Rendr makes the voice, music and effects from text.

1. Open [Rendr](/) and click “How to connect” to add it to your agent.
2. Sign in and choose a plan.
3. Save your script as script.txt and paste this prompt.

```prompt
Use Rendr to make the sound for this film. First show me the narrators and the total price. Wait for my yes before you spend anything.

Voiceover: read my script in script.txt with a calm, deep voice.
Music: Instrumental sci-fi film cue, 23 seconds, 100 BPM. Low synth pulse and deep strings from the start. A big hit at 4.7 seconds, then fast drums. A second hit at 11.3 seconds. Drops to a thin, tense pulse at 13 seconds, opens into a wide, proud theme at 15 seconds, and ends on one long low note. No vocals.
Effects: a heavy ship flying past, two engine boosts, and a turret motor turning.

Then place each line in its shot and each effect on its exact frame in preview.mp4. The voice must always be the easiest thing to hear. Set the loudness to -14 LUFS with peaks under -1 dB. Save sound.wav and a preview with sound.
```

![The Get connected window on Rendr](connect.jpg "The “How to connect” window.")

*A first pass costs about 15 credits. That covers 5 for the voice, 6 for the music and 4 for the effects.*

## Step 12. Render the Final Frames

Render the approved scene as numbered PNG files. If the render stops, you can pick up at the first missing frame.

| Setting | What we used |
| --- | --- |
| Size | 1920x804 |
| Length | 23 seconds, 552 frames |
| Frame rate | 24 fps |
| Render engine | Cycles, 64 samples, with denoising |
| Motion blur | On |

We timed frames on our Mac and on a cloud GPU to estimate the total render time.

| Where | One frame | Estimated time for 552 frames |
| --- | --- | --- |
| Our Mac (M1, 8 GB) | 46 to 84 seconds | About 11 hours |
| Rendr (RTX PRO 6000) | 1.6 seconds | About 20 minutes |

### Option 1. Use Your Own Computer

This is free but slow, so run it overnight. Keep your computer plugged in and stop it from going to sleep.

```prompt
Set up the final render: 1920x804, 24 fps, Cycles on my graphics card, 64 samples with denoising, motion blur on, numbered PNG pictures.

Time one frame from each shot and tell me how long the whole film will take. If it is more than 12 hours, suggest what to lower and show me the difference in one picture.

After I say yes, render one shot at a time in the background. Skip frames that already exist, so we can stop and continue. After each shot, check for missing, dark or broken frames.
```

### Option 2. Use Rendr

We used this option. Rendr runs Blender on fast computers in the cloud, so your own computer stays free.

1. Get the rendr command from the [GPU page](/dashboard?tab=gpu).
2. Put your own credit limit in this prompt and paste it.
3. Check the test frames and the price before you say yes to the full render.

```prompt
Use the rendr command to render final.blend. Check the scene first and show me the estimate.

After I say yes, time four frames, compare them with our approved stills, and tell me the measured cost. Wait for a second yes before the full render. My limit is [your limit] credits.

Write down the job ID, so that we can continue the download if my internet drops. At the end, check that every frame is there and that all machines are off.
```

![Four test frames of the ship](test_frames.jpg "Our four test frames.")

*Our estimate came to about 84 credits on the RTX PRO 6000 with the Studio plan. We didn’t time this scene on the Creator plan’s GPU. Run the test on your chosen card and check [current prices](/pricing) before you commit.*

## Step 13. Put It All Together

```prompt
Join the final frames and sound.wav into film.mp4 at 24 fps, in high quality.

Then check the finished file: all 552 frames are there, the size and length are right, and there are no black frames, sudden jumps or flicker. Check that each sound still matches the picture. Show me a sheet of frames from start to end and tell me about anything that looks wrong.
```

![Twelve frames from the finished video](final_sheet.jpg "12 frames from the finished video, from start to end.")

Watch the whole video on your phone with the sound on. If it looks and sounds right, post it.

## Start With a Smaller Video

If this is your first 3D video, make one ship and two shots. You still learn every step.

```prompt
Help me make a 10-second cinematic video of one original spaceship in Blender. Give me three ideas for the ship first.

After I choose, work in this order and stop for my yes after each step: pictures, plan, simple blocks, details, paint, light, two shots, rough video, sound, final render. Show me a picture or a clip every time. Tell me the price before anything that costs money.
```

> Ready to render your film? [Try Rendr](/)

## Got Any Questions Left?

### Do I need to know Blender?

No. Your agent writes the scripts and runs Blender. You look at the pictures and say what is wrong.

### How much does it cost?

Blender and FFmpeg are free. You pay for your AI agent, and for your image tool if it isn’t free. You can also make the sound and the final frames yourself for free.

### How long does it take?

Our project ran from December 9 to December 19, with breaks. We also threw away one full version. A 10-second video with a simpler ship is much less work.

### Can I make something other than a spaceship?

Yes. The same steps work for a car, a robot, a building or a product. Change the pictures, the plan and the shots.

### What if a shot looks bad?

Say exactly what is wrong and give the time or the frame number. Ask for one still picture before you ask for the whole shot again.

---

The image prompts are the ones we used. The other prompts are cleaned-up versions of ours. The Kestrel is our own design. Product names belong to their owners.
