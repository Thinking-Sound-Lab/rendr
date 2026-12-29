# Rendr 3D animation skills

Your AI agent directs, and your computer does the work. You describe a video, and the agent writes it, builds it, animates it and edits it with you.

This download has two skills:

- **`rendr-3d-animation`** makes any 3D animation in Blender: a story, explainer, product video or Short.
- **`stickman`** makes one kind of Short: a strange act with a hidden reason, told in about a minute, with flat ink-drawn people in a lit 3D world. It doesn't need Blender: it draws in the browser you already have.

## What you need

- An AI agent that can use skills and run commands on your computer: Claude (in a terminal or the desktop app's Code tab), Codex, or another agent that reads `SKILL.md` files. You use your own account.
- For `rendr-3d-animation`: [Blender](https://www.blender.org/download/), free.
- For `stickman`: Chrome, Edge, Brave or Chromium.
- [Python 3](https://www.python.org/downloads/) and [FFmpeg](https://ffmpeg.org/download.html), both free. Your agent checks for them and can help you install them, along with the free Python packages `stickman` uses.

## Install

Unzip the download. You get one folder, `rendr-skills`, with a folder for each skill. Copy `rendr-3d-animation` and `stickman` to your agent's skills folder, side by side, then start a new session.

| Agent | Skills folder |
| --- | --- |
| Claude | `~/.claude/skills/` |
| Codex | `~/.agents/skills/` |
| Another agent | Its own skills folder, or tell it to read each folder's `SKILL.md` |

`~` is your home folder. On Windows that is `C:\Users\<your name>`. Create the skills folder if it isn't there.

You can also hand it to your agent: "Install both skills in ~/Downloads/rendr-skills.zip for me."

## Make something

> Use the rendr-3d-animation skill to make a 15-second 3D animation of a toy train circling a Christmas tree at night.

For the Short format, type `/stickman` in Claude, or `$stickman` in Codex, followed by a topic if you have one:

> /stickman Suggest three ideas about old engineering tricks that looked silly.

Your agent first asks whether you'll provide the voiceover or want Rendr to make it. For `rendr-3d-animation` it also asks whether to use Blender on your computer or Rendr's cloud GPU. `stickman` always draws on your computer, for free.

Your own voice and your own computer cost nothing more. Rendr's voiceover and cloud GPU need a [Rendr monthly plan](https://rendr.thinkingsoundlab.com/pricing?utm_source=animation-skill), which isn't part of this purchase.

This is the version on sale when you bought it. It keeps working, and it doesn't update. A Rendr plan includes both skills with their updates and any new skills.

Start short. A long or detailed Blender film can take a home computer hours to render, and your agent tells you how long before it starts.

## Using it

This copy is for you. Use it for as many videos as you like, including paid and client work. What you make is yours. Please don't share, resell or publish the skills' files.

Help: support@thinkingsoundlab.com
