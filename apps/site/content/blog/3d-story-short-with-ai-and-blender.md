---
title: How to Make a 3D Story Short With AI and Blender
description: A step-by-step guide to making a 3D animated story Short with an AI agent and Blender, with prompts to copy and the result of every step.
date: 2026-12-28
tag: YouTube
cover: /blog/3d-story-short.jpg
coverAlt: Three scenes from a 3D Short made with Rendr: the farmer at his window, the burning scarecrow and the footprints
related: /product/faceless-videos
layout: guide
---

![Five scenes from the film: the torn scarecrow, the farmer at the window, the fire, the footprints and the house at sunset](hero.jpg)

This guide shows how we made a 62-second 3D story about a scarecrow that moves closer to a house every night. An AI agent writes the Blender scripts. You choose the story, look at each result, and say what to fix. Follow the 11 steps in order and use the prompts for your own story.

**Key Takeaways**

- Work in this order: script, voice, shot plan, models, still pictures, animation, fixes, sound, final render, captions.
- Make the voice before the pictures. The time of each word tells you when each action should happen.
- Check still pictures and a rough version first. The final render is the slowest step, so do it once.
- You can do every step on your own computer, for free, apart from your AI agent.
- Start with 20 to 30 seconds. Our film has 16 shots and 1,861 frames, which is a lot for a first try.

![The finished film, 62 seconds, with sound](film.mp4 "The finished film: “The Scarecrow That Moved Closer Every Night.”")

## What Do You Need?

You need three tools. You don’t need to know how to use Blender.

| Tool | What it does | Cost |
| --- | --- | --- |
| An AI agent that can run commands, such as Claude Code or Codex | Writes the scripts and runs Blender for you | Paid plan or usage |
| [Blender](https://www.blender.org/download/) | Builds, animates and renders the 3D scenes | Free |
| [FFmpeg](https://ffmpeg.org/download.html) | Joins the frames, sound and captions into a video | Free |

## Step 1: Set Up Your Tools

1. Install Blender and FFmpeg. We used Blender 5.2.
2. Make a new empty folder for your film.
3. Open your AI agent in that folder and paste this prompt.

```prompt
I want to make a one-minute vertical 3D story film with you. You write the Blender Python scripts and run Blender in the background. I check the pictures.

First check that Blender, Python 3 and FFmpeg work on this computer, and that FFmpeg can burn in ASS captions. Tell me what is missing and ask before you install anything. Then render one test picture of a cube at 1080x1920 and show it to me.
```

When you see the cube, your tools work. As you build, you can open your scene in Blender at any time to look around.

![The farm open in Blender, seen from above](blender.jpg "Our farm open in Blender, later in the project.")

## Step 2: Write the Script

Start with the script, because it is the easiest thing to change. Good story scripts do four things:

- **Start with the strange event.** The first sentence shows the problem.
- **Use one picture per sentence.** If you can’t draw a line, cut it.
- **Make things worse.** Each try to fix the problem should fail.
- **Explain it near the end.** One discovery changes how we see everything before it.

```prompt
Write a short fiction story for a vertical video, about 60 seconds long, told by one narrator in the past tense.

Idea: a farmer’s scarecrow stands closer to his house every morning.

Rules:
- Start with the strange event. No introduction.
- Use short, plain sentences in time order. Each one must be something we can see.
- He tries to solve it three times, and each try makes it worse.
- Near the end, one discovery explains everything.
- End on a last line that is scarier than the mystery.

Show me the script, the number of words, and how long it takes to read aloud.
```

Read the script aloud with a timer. Our narrator is fast and says 222 words in about a minute. At a calm speed, one minute is about 150 words.

### The Result: Our Full Script

![The farmer looks out of his window](beat-hook.jpg) **The start.** He looked out of his window and saw that his scarecrow had moved closer to the house.

![The farmer touches the torn coat](beat-problem.jpg) **The problem.** He thought it was a joke, so he carried it all the way back to the field. The next morning, it was even closer. Its coat was torn. He tied it to a post with thick rope, but that night the rope snapped, and by morning, it was standing in his yard.

![The scarecrow on the porch at night](beat-turn.jpg) **It gets worse.** Now he was scared. He locked every door and stayed awake. Hours later, he heard wood creaking outside, so he slowly looked through the window. The scarecrow was right outside his door, with its back to him. He dragged it across the yard and threw his lantern at it. It didn’t fight back. Even as it burned, it kept facing the corn. He watched until only ashes were left, and for the first time in days, he slept.

![Footprints and four ghostly scarecrows](beat-twist.jpg) **The answer.** In the morning, he walked outside and froze. There were huge footprints in the mud, coming out of the corn. They led to every place the scarecrow had stood, and they stopped there. You see, something had been coming for him every night, and every night, the scarecrow had stepped in front of it.

![The farmer's frightened face](beat-payoff.jpg) **The last line.** As the sun went down, he heard heavy footsteps in the corn. And this time, nothing was standing in its way.

## Step 3: Record the Voice

Record the voice before you make any pictures. Then you know the exact second of each word, and every action can match it.

1. Go to a small, quiet room. Curtains and clothes help to stop echo.
2. Hold your phone about a hand’s length from your mouth.
3. Read the full script three times and keep the best one.
4. Put the recording in your film folder and paste this prompt.

```prompt
My recording is voice.wav and the script is script.txt.

Remove hum, shorten long pauses, and keep my voice natural. Then use Whisper on this computer to find the start and end time of every word. Compare it with the script and list any word that is missing or different.

Save voice_clean.wav and words.json, and tell me the total length.
```

**Don’t want to use your own voice?** Use an AI voice. We made ours with [Rendr](/), using a narrator called Jeremy. [Connect Rendr](#render-faster-with-rendr) to your agent, then ask it to list the narrators, show the price, and read your script. You get the word times with the voice.

![Sound wave of the first sentence with the start of each word marked](voice.png)
![First 16 seconds of the voice](voice.mp3 "The result: our first sentence, with the start of every word marked. Press play to hear the first 16 seconds.")

## Step 4: Plan Each Shot

Now split the script into shots. Give each shot one place, one main action and one camera move. Write down the word that each action lands on.

```prompt
Make a shot plan from script.txt and words.json. The video is 1080x1920 at 30 frames a second.

For each shot, give me: the line, the start and end frame, what we see, where the camera starts and ends, the light, the sound, and the exact word each action lands on.

Keep faces and important objects above the caption area. Then list every place, person and prop we need to build, and tell me which one is the hardest.
```

### The Result: One Shot From Our Plan

| Shot 5 | Plan |
| --- | --- |
| Line | “but that night the rope snapped,” |
| Frames | 383 to 434 |
| Picture | The rope shakes. One strand breaks, then the whole rope snaps. |
| Camera | Moves in on the rope, then swings sideways with the snap |
| Light | Blue night, light rain, moonlight |
| Key word | The rope breaks on “snapped,” at frame 419 |

Also write a few rules for the whole film. In ours, the scarecrow always has its back to the house, and we never clearly see the thing in the corn.

## Step 5: Build the Characters and Places

Build one thing at a time and check it before you start the next. Use real sizes, so shadows, steps and camera moves look right. Our scarecrow is 1.85 metres tall.

- **People.** MPFB is a free Blender add-on that makes realistic people with clothes and a skeleton. Our farmer started there.
- **Objects and surfaces.** BlenderKit and Poly Haven have free models and textures. Check the licence of each one.
- **Everything else.** Ask your agent to build it. Our house, corn, rope and scarecrow came from scripts.

```prompt
Build the scarecrow on its own, at real size: 1.85 m tall, burlap head, stitched mouth, two different button eyes, straw at the neck and cuffs, old hat, long brown coat with three rips, rope belt.

Give it a skeleton so it can lean and be carried. Show me four pictures: front, back, face and the rips. Look at them first and fix anything that floats, pokes through or looks unfinished.

After I say yes, do the same for the farmer, the house and the field.
```

![Full scarecrow](sc-front.jpg)
![Scarecrow face](sc-face.jpg)
![Farmhouse](w-house.jpg)
![Blue room](w-room.jpg)
![Corn field](w-corn.jpg "The result: the scarecrow, its face, the house, the room and the corn.")

## Step 6: Check Still Pictures

Before you animate, make one full-size picture for each important moment. A picture is quick to change. An animated scene is not. Fix the light, colours and framing now.

Look at each picture on your phone and ask:

- Can I tell what is happening right away?
- Is a head, hand or foot cut off by mistake?
- Does the picture give away the ending? One of our early pictures showed the footprints too soon, so we removed them.

```prompt
Render one still at 1080x1920 for each key moment in the shot plan, with the final light and colours.

Check every picture before you show me. Look for unclear subjects, cut-off body parts, floating objects, and anything that gives away the ending. Then show them side by side in story order.
```

![Farmer at the window](still-01.jpg)
![Farmer touches the torn coat](still-03.jpg)
![Scarecrow outside the door](still-09b.jpg)
![Footprints and ghostly scarecrows](still-13.jpg "The result: four of our test pictures. We improved the hair and other details later.")

## Step 7: Animate a Rough Version

Animate the full story at half size and low quality, then add the voice. At this point, check only the movement and the timing.

- **Keep people alive.** They should breathe, blink and shift their weight, even when they stand still.
- **Keep contact.** Feet stay on the ground and hands stay closed around objects.
- **Follow the words.** Start or finish each action on its key word.

```prompt
Animate shot 10 from the plan: he drags the scarecrow across the yard, then throws his lantern at it.

Match the actions to the word times. He must breathe, blink and lean his weight into the pull. Keep his feet planted when they carry weight, and keep his hands touching the coat on every frame.

Render it at 540x960 with low samples, add the voice, and show me the clip. Then list what still looks wrong.
```

Do one shot at a time until the whole film is done.

![The same scene as grey shapes, rough render and final render](stages-loop.mp4 "The result: one scene as grey shapes, as a rough render and as the final render. The movement is the same in the rough and the final.")

## Step 8: Find and Fix Mistakes

Watch the rough version once with sound and once without. Then look at large frames from every shot. Give your agent one clear note at a time. “His arm comes through his shirt at the start of shot 3” is a good note. “Make it better” is not.

```prompt
Check every shot in the rough version. For each one, make a sheet of frames at least 300 pixels wide, including the first and last frame.

Look for arms or props going through bodies, floating objects, sliding feet, empty hands, cut-off heads, sudden jumps and frames that are too dark.

Give me a list with shot and frame numbers. Fix the worst ones first and show me before and after.
```

![Before and after: the arm no longer comes through the shirt](fix-arm.jpg)
![Flat black hair, then brown hair with real strands](fix-hair.jpg)
![Thin flames, then fire that wraps around the body](fix-fire.jpg "The result: three of our fixes. The arm no longer comes through the shirt, the hair has real strands, and the fire wraps around the body.")

## Step 9: Add Music and Sound Effects

Add sound when the timing is final. Music sets the mood. Effects such as creaks, footsteps and fire make the pictures feel real. The voice must always be the easiest thing to hear.

1. Choose one music track and a few effects from a free library, such as [Mixkit](https://mixkit.co/) or the YouTube Audio Library.
2. Read the licence and save the name and link of each file.
3. Put the files in your film folder and paste this prompt.

```prompt
My music is music.mp3 and my effects are in the sfx folder. Put each effect on the exact frame where it happens in the shot plan.

Cut the music on the beat so that it gets bigger at the fire, goes quiet when he sleeps, and stops before the last line.

Keep the music about 25 dB below the voice while he speaks, and about 20 dB below in the pauses. Set the final loudness to -14 LUFS with peaks under -1 dB. Save it as sound.wav and make a rough video so I can listen.
```

**Can’t find the right track?** You can make one. We described this music to Rendr, got two versions, and chose the one that fit the film better:

```prompt Music description
Suspense instrumental for a scary farm story, 80 BPM. Muted low strings pulse like a heartbeat, with single dark piano notes. Starts quiet, gets tighter, is big in the middle, suddenly calm, then a slow heavy build that stops on one low hit. No vocals.
```

![Nine-second clip with the finished sound](sound.mp4 "The result: turn on the sound to hear the voice, music and effects together.")

![Sound waves of the voice, effects and music for the whole film](mix.png "The voice, effects and music for the whole film. Each one is drawn at its own scale.")

## Step 10: Render the Final Frames

Rendering turns your 3D scenes into finished pictures. Start when everything else is approved. Save numbered pictures, not a video. If the render stops, you keep every frame that is done.

| Setting | What we used |
| --- | --- |
| Size | 1080x1920 |
| Frame rate | 30 frames a second |
| Render engine | EEVEE |
| Samples | 32 |
| Motion blur | On, light |

### Render on Your Computer

Time a few frames first, then multiply. On our M1 Mac with 8 GB of memory, one frame took 11 to 15 seconds. The whole film would take about 7 hours, so run it overnight.

```prompt
Set up the final render: 1080x1920, 30 fps, EEVEE, 32 samples, light motion blur, numbered PNG pictures.

Time three frames from different shots and tell me how long the whole film will take. Then render one shot at a time in the background. Skip frames that already exist, so we can stop and continue. After each shot, check for missing, dark or broken frames.
```

### Render Faster With Rendr

If your computer is slow, or you need it for other work, render in the cloud. [Rendr](/) runs Blender on cloud graphics cards. It made 1,617 of our 1,861 final frames in about 90 minutes.

1. Open Rendr, press “How to connect,” and add it to your agent. This also lets your agent make voices and music.
2. Sign in and choose a plan.
3. Get the rendr command from the [GPU page](/dashboard?tab=gpu), so it can use the Blender files on your computer.
4. Paste the prompt below.

```prompt
Use the rendr command to render scene.blend at 1080x1920. Check the scene first and show me the estimate.

After I say yes, time four frames and tell me the measured cost. Wait for a second yes before the full render. My limit is [your limit] credits. Stop before you reach it, check every frame, and make sure all machines are off at the end.
```

![Rendr's Get connected window](connect.jpg "The “How to connect” window on Rendr.")

![Final quality clip: the camera flies through the window](render-loop.mp4 "The result: final frames from the window scene.")

## Step 11: Add Captions and Finish the Video

Many people watch without sound, so add captions. We show one word at a time, in bold white with a dark edge, in the lower part of the screen. The word times from Step 3 tell each caption when to appear.

```prompt
Make captions from words.json: one word at a time, bold white with a dark outline, centred, about 78% down the screen. Words shorter than 0.12 seconds share a card with the next word.

Join the frames, sound.wav and the captions into film.mp4 at 1080x1920. Also make a version without captions.

Then check the finished video: number of frames, length, loudness, dark or frozen frames, sudden jumps, and every spoken word against the script. Show me 24 frames from start to end.
```

![Clip with captions](captions-loop.mp4 "The result: captions that follow the voice. His hand touches the coat on the word “torn.”")

Before you post, watch the video on your phone and check these things:

- **Sound.** You can hear every word.
- **Captions.** The app’s title and buttons don’t cover them.
- **Labels.** The title or description says the story is fiction. Check each app’s rules for AI voices and pictures.
- **Cover.** Use one strong frame and a few large words.

![Twenty-four frames from the finished film](check.jpg "The result: 24 frames from the finished film, from start to end.")

## How Much Does It Cost?

You can make the whole film on your own computer and pay only for your AI agent. We used Rendr for some parts and paid about $9.

| Part | On your computer | What we paid Rendr |
| --- | --- | --- |
| Voice | Free | About $0.30 |
| Two music tracks, three effects | Free | $0.55 |
| Rough version and speed test | Free | $2.38 |
| Final render | Free, about 7 hours | $5.92 |
| **Total** | **Free** | **About $9** |

*Our costs from December 2026, on a pay-as-you-go account and without the AI agent. Our Mac also made part of the rough version and 244 of the final frames. New Rendr accounts use monthly credits. See the [current prices](/pricing).*

## Make Your First Short

Start small: one place, one character and one strange event. A short film that you finish will teach you more than a long one that you don’t.

```prompt
Help me make a 20-second vertical 3D story film with one place, one character and one strange event. Give me three ideas first.

After I choose, work in this order and stop for my yes after each step: script, voice, shot plan, models, still pictures, rough animation, fixes, sound, final render, captions. Show me a picture or a clip every time, and tell me the price before anything that costs money.
```

> Ready to render your film? [Try Rendr](/)

## Got Any Questions Left?

### Do I need to know Blender?

No. Your agent writes the scripts and runs Blender. You need to look closely at the pictures and say what is wrong.

### How long does it take?

Our film took two days. A 20-second film with one place and one character is much less work.

### Do I have to use Rendr?

No. You can record your own voice, use free music and render on your own computer. Rendr helps when you want an AI voice, new music or a faster render.

### What if my agent makes a bad shot?

Say exactly what is wrong and give the shot number. Ask for a still picture before you ask for the full animation again.

### Why don’t my captions show?

Some versions of FFmpeg can’t draw ASS captions. Ask your agent to check for the “ass” filter and to suggest a full version of FFmpeg.

### Can I use the video for my business?

It depends on what you put in it. Check the licence of every model, sound and music track, and the terms of any AI voice or music tool.

---

“The Scarecrow That Moved Closer Every Night” is a made-up story, told by an AI voice. Product names belong to their owners.
