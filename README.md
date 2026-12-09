# rendr

Build Blender scenes with Claude Code or Codex, then render them on cloud GPUs so your computer
stays free.

**Status:** early. The desktop app, `rendr check`, the GPU image and `rendr render` work; so far `rendr render`
has only rendered small test scenes on AWS.

## Desktop app

```bash
pnpm install
pnpm desktop
```

Choose a project folder, then chat with Claude or Codex; pick the agent and model under the message
box. rendr uses your existing logins, so sign in to them first (`claude auth login`, `codex login`).
When an agent wants to run a command or change files, rendr asks you first. The Scene check panel
opens a saved `.blend` and lists anything that would break a cloud render.

## Requirements

- Node 24+ and pnpm
- Blender 5.2 (the cloud machines run 5.2.2)

## Command line

Install the `rendr` command once, so you and your agents can run it from any folder:

```bash
pnpm cli:link    # links ~/.local/bin/rendr, and the rendr skill for Claude Code and Codex
rendr check ~/path/to/scene.blend
```

(`pnpm rendr ...` also works from inside this repo.)

To package rendr for people without Node or this repo, run `pnpm cli:build` (this computer's system) or
`pnpm cli:build --all` (macOS and Linux, Apple Silicon/ARM and Intel). Each
`dist/rendr-<version>-<system>.tar.gz` holds the command, its own Node and an `install` script: unpack it
and run `./install`, which puts `rendr` in `~/.local/bin` and the skill in Claude Code and Codex.

Commands never prompt: anything that starts a machine (and so spends your rendr balance) needs `--yes`. Add `--json` for machine-readable output. Exit codes: 0 done, 1 failed or not
ready, 2 wrong usage.

`rendr check` opens the scene in background Blender and reports anything that would break a cloud
render: missing textures or fonts, unbaked simulations, no camera, or a Blender version the cloud
can't open. It also estimates the cost and time. It exits with code 1 when something must be fixed.

## Cloud GPU

rendr's GPUs (RTX PRO 6000, L40S, L4, A10G) run in rendr's own cloud, with Blender installed. You need a rendr
account and a balance, never a cloud login of your own: sign in, then top up on the website's dashboard ($10 to
$1,000 at a time, through Dodo Payments). Machines are charged by the second from the balance while they're on,
booting and idle included, and rendr starts one only when the balance is $10 or more.

```bash
rendr login        # approve the sign-in in your browser
rendr whoami       # your balance, and whether it's enough to start a machine
rendr gpu start    # a fresh machine, ready in a few minutes ($5.05/hour for an RTX PRO 6000)
rendr gpu status   # whether it's on, and what this run has cost
rendr gpu stop     # deletes the machine
```

A machine switches itself off (which deletes it) after 15 minutes without a render, after 6 hours in all, and when
your balance runs out. You can also start and stop it from the app's Cloud GPU panel, or let the agents do it after
asking you.

How it works: the rendr command talks to rendr's GPU server (`packages/server`, deployed by `packages/infra` on ECS
Fargate), which starts machines in rendr's AWS account, meters them, and keeps your files in your own folder of
rendr's storage, where no other customer's machine can reach them. rendr's admin makes the image every machine
starts from with `rendr gpu setup` (on rendr's AWS profile).

## Render on the cloud

```bash
rendr render ~/path/to/scene.blend          # checks the scene, shows the plan and a rough cost; starts nothing
rendr render ~/path/to/scene.blend --yes    # renders, downloading the results to renders/<scene>/ beside the .blend
rendr job <id>                              # progress of a job started with --no-wait; --wait follows it
```

rendr packs the scene (textures and other files go inside the .blend; caches, clips and image sequences
Blender can't pack are uploaded beside it), uploads it to your folder of rendr's storage, and starts
GPU machines, each rendering a run of frames. Frames download as they finish, and each
machine deletes itself when its frames are done. `--frames 1-120` and `--machines 2` override the scene's
range and rendr's choice. Job files are deleted from S3 after 7 days.

If the scene saves a video (Output › Media Type: Video), machines render PNG frames and the last one to
finish joins them into the video with Blender's own encoder, using the scene's settings and sound. Only
the video downloads. If making it fails, the frames download instead.

A machine checks for its GPU before rendering. If it can't find one, it stops and reports why rather than
let Blender render on the CPU, which would be far slower on a machine billed by the hour.

Each machine reaches its files through a storage proxy that signs its requests with credentials for your folder
only, so one customer's machine can't read another's files whatever runs on it.

## Use it from Claude Code or Codex

After `pnpm cli:link`, Claude Code and Codex have a `rendr` skill that teaches them the command, including
its rules: ask you before `rendr render --yes`, `rendr project ... --yes` or `rendr gpu start` (they spend your
balance), tell you your balance and the top-up link when it's too low, and stop the GPU when rendering is done.

The desktop app gives its chats rendr's MCP server instead, so starting the machine goes through the app's
approval card. To use the MCP server in Claude Code or Codex directly, register it once, using the absolute
path to this repo:

```bash
claude mcp add rendr -- node /path/to/rendr/packages/mcp/src/main.ts
codex mcp add rendr -- node /path/to/rendr/packages/mcp/src/main.ts
```

## Roadmap

1. Cloud speed test: one RTX PRO 6000 machine renders sample frames in EEVEE and Cycles.
2. `rendr render`: split frames across GPU machines, join them into the scene's video, download it.
3. MCP render tools, so agents can start and track renders.
4. Desktop app: render queue, gallery, credits, and handing work between Claude Code and Codex.
