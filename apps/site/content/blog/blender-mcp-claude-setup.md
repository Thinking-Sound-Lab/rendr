---
title: How to Set Up Blender MCP With Claude
description: Three ways to connect Claude to Blender with MCP: the official connector, a community server and a cloud server. What each needs and which to pick.
date: 2026-12-19
tag: AI agents
cover: /blog/blender-mcp.jpg
coverAlt: A train platform at sunset, half drawn in ink and half as the finished Blender render
related: /product/blender-mcp
---

Blender MCP lets Claude work in Blender for you. You ask for "a low-poly lighthouse on a cliff at dusk", and it adds the models, lights and camera. There's more than one way to set it up, and the right one depends on whether you want Claude in the Blender on your desk or in one that runs in the cloud.

## What MCP does

MCP stands for Model Context Protocol. It's a standard way for AI apps to use outside tools. An MCP server for Blender offers tools such as "run this Python" or "show me the scene", and Claude decides when to use them.

Blender can be controlled almost entirely through Python, which is why this works so well. Claude writes the script, the server runs it and Claude looks at the result.

## Option 1: the official Blender connector

Blender's developers make a connector that works with Claude's desktop app. Choose it if you want help with a scene you have open.

You need Blender 4.2 or newer on the same computer, and the Claude desktop app. In short:

1. Add the Blender connector in Claude's connector settings.
2. Install its add-on in Blender, and turn it on under Edit → Preferences → Add-ons.
3. Start the MCP server from the add-on, and leave Blender open.
4. Ask Claude something simple, such as "What's in my Blender scene?"

Anthropic's [tutorial](https://claude.com/resources/tutorials/using-the-blender-connector-in-claude) has the current steps with pictures. Because the connector talks to Blender on your computer, it doesn't work from Claude in a browser.

## Option 2: a community server

Before the official connector there was [an open-source server](https://github.com/ahujasid/mcp-for-blender), first called blender-mcp and now named MCP for Blender. It also pairs an add-on with a local server, and it works with other MCP clients. It's a third-party project, so read what it does before you install it.

## Option 3: a cloud Blender MCP server

With the first two, Claude uses your Blender and your graphics card. A cloud server brings its own. [Rendr's MCP server](/product/blender-mcp) gives your agent a Blender project on an NVIDIA GPU, so there's nothing to install, and your computer can be off while it renders.

In a terminal with Claude Code, add the server:

```
claude mcp add --transport http rendr https://rendr.thinkingsoundlab.com/mcp
```

Then open Claude, type `/mcp`, choose rendr and sign in. For Codex, use these two commands:

```
codex mcp add rendr --url https://rendr.thinkingsoundlab.com/mcp
codex mcp login rendr
```

You need a [Rendr plan](/pricing), since the GPU runs in the cloud. The agent is told to show you an estimate and wait for your approval before it starts one.

## Which one should you use?

| You want to | Use |
| --- | --- |
| Change the scene that's open on your screen | The official connector |
| Use a local server with another AI client | The official connector or the community server |
| Build a scene without installing Blender | A cloud server |
| Render an animation without tying up your computer | A cloud server |
| Make a finished Short with narration | A cloud server with a film workflow, such as [Rendr](/product/faceless-videos) |

You can connect more than one. Just say which you mean: "use the local Blender" or "use Rendr".

## Try these prompts first

Start with something you can check at a glance:

- "Make a wooden table with a lamp on it. Use warm light from the left, then show me a preview."
- "Move the camera lower and closer, and blur the background a little."
- "List the materials in this scene and tell me which ones have missing textures."

Ask for one change at a time. When a result is off, say what you see rather than which setting to change. "The shadow under the cup is too hard" is enough.

## Stay safe

Any of these servers lets an AI run Python inside Blender, and Python can read and change files. A few habits help:

- Save your file first, or work on a copy.
- Leave approvals on, and read what the agent asks to run.
- Connect only servers you trust. A web page or file that the agent reads could contain instructions meant to mislead it.
- Remove servers you've stopped using. On Rendr, you can sign an agent out under Devices.

## If Claude can't see Blender

**The tools don't appear.** Restart the client, then type `/mcp` in Claude Code, or check the connector settings in the desktop app.

**The connection is refused.** For a local server, check that Blender is open and that the add-on's server has been started.

**A cloud server asks you to sign in again.** Open `/mcp` and authenticate once more.

Once it's connected, try [planning a 3D Short](/blog/make-3d-youtube-shorts-with-ai) or sending a scene to [cloud rendering](/product/blender-cloud-rendering).
