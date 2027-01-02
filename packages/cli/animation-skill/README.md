# Rendr skills for video

Your AI agent directs, and your computer does the work. You describe a video, or hand over one you filmed, and the agent makes it with you.

This download has five skills. Two make animation:

- **`rendr-3d-animation`** makes any 3D animation in Blender: a story, explainer, product video or Short.
- **`stickman`** makes one kind of Short: a strange act with a hidden reason, told in about a minute, with flat ink-drawn people in a lit 3D world. It doesn't need Blender: it draws in the browser you already have.

Three edit a video you filmed of someone talking:

- **`cobalt-reels`** makes a tutorial reel, with the demo above you, captions and numbered cards.
- **`crimson-studio-reels`** gives you a dark studio look, with a fast opening and big type.
- **`cutalike`** measures how a reel you like is cut, then edits yours the same way.

## What you need

- An AI agent that can use skills and run commands on your computer: Claude (in a terminal or the desktop app's Code tab), Codex, or another agent that reads `SKILL.md` files. You use your own account.
- [Python 3](https://www.python.org/downloads/) and [FFmpeg](https://ffmpeg.org/download.html), both free, for all five.

| Skill | Also needs |
| --- | --- |
| `rendr-3d-animation` | [Blender](https://www.blender.org/download/), free |
| `stickman` | Chrome, Edge, Brave or Chromium |
| `cobalt-reels` | A Mac or Linux computer, Python 3.11 or later, [Node](https://nodejs.org/), and Chrome, Edge, Brave or Chromium |
| `crimson-studio-reels` | A Mac or Linux computer |
| `cutalike` | A Mac or Linux computer, Node 22 or later, and Chrome, Edge, Brave or Chromium |

Your agent checks for these and can help you install them, along with the free packages some skills use. It asks first.

## Install

Unzip the download. You get one folder, `rendr-skills`, with a folder for each skill. Copy the five folders to your agent's skills folder, side by side, then start a new session.

| Agent | Skills folder |
| --- | --- |
| Claude | `~/.claude/skills/` |
| Codex | `~/.agents/skills/` |
| Another agent | Its own skills folder, or tell it to read each folder's `SKILL.md` |

`~` is your home folder. On Windows that is `C:\Users\<your name>`. Create the skills folder if it isn't there.

You can also hand it to your agent: "Install the skills in ~/Downloads/rendr-skills.zip for me."

## Make something

> Use the rendr-3d-animation skill to make a 15-second 3D animation of a toy train circling a Christmas tree at night.

For the others, type the skill's name after `/` in Claude, or after `$` in Codex, then say what you want:

> /stickman Suggest three ideas about old engineering tricks that looked silly.

> /cobalt-reels Edit talk.mp4 into a tutorial. The screen recording is demo.mp4.

> /cutalike Edit talk.mp4 like reel.mp4.

For the two animation skills, your agent first asks whether you'll provide the voiceover or want Rendr to make it. For `rendr-3d-animation` it also asks whether to use Blender on your computer or Rendr's cloud GPU. The other four always work on your computer.

Your own voice and your own computer cost nothing more. Rendr's voiceover and cloud GPU need a [Rendr monthly plan](https://rendr.thinkingsoundlab.com/pricing?utm_source=animation-skill), which isn't part of this purchase.

This is the version on sale when you bought it. It keeps working, and it doesn't update. A Rendr plan includes all five skills with their updates and any new skills.

Start short. A long or detailed Blender film can take a home computer hours to render, and your agent tells you how long before it starts.

## Using it

This copy is for you. Use it for as many videos as you like, including paid and client work. What you make is yours. Please don't share, resell or publish the skills' files.

Help: support@thinkingsoundlab.com
