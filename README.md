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

Commands never prompt: anything that creates or deletes
something in AWS needs `--yes`. Add `--json` for machine-readable output. Exit codes: 0 done, 1 failed or not
ready, 2 wrong usage.

`rendr check` opens the scene in background Blender and reports anything that would break a cloud
render: missing textures or fonts, unbaked simulations, no camera, or a Blender version the cloud
can't open. It also estimates the cost and time. It exits with code 1 when something must be fixed.

## Cloud GPU

rendr renders on g7e.2xlarge machines (RTX PRO 6000 Blackwell) in your AWS account's default VPC. It
sets one machine up once and saves its disk as an **image**. Starting the GPU makes a fresh machine from
that image; switching it off deletes the machine. Between renders only the image is kept, so the same
image can later start several machines at once. Tell rendr which AWS profile to use, then make the image:

```bash
echo '{"awsProfile": "your-sso-profile"}' > ~/.rendr/config.json
aws sso login --profile your-sso-profile
rendr gpu setup          # shows what it creates and what it costs; nothing is created
rendr gpu setup --yes    # ~50 min: installs Blender and PyTorch, checks the GPU, saves the image, deletes the machine
```

Setup carries on in AWS by itself. If you stop watching (Ctrl-C, or `--no-wait`), `rendr gpu status`
shows how far it has got, and `rendr gpu setup` picks up following it.

Then start and stop the GPU from the app's Cloud GPU panel, from the agents, or with:

```bash
rendr gpu start    # a fresh machine from the image, ready in a few minutes
rendr gpu status   # whether it's on, and what this run has cost
rendr gpu stop     # deletes the machine; the image stays
```

A machine costs about $3.36/hour while on, and switches itself off (which deletes it) after 15 minutes
without a render. Keeping the image costs at most $3.75/month (AWS bills the space it actually uses).
`rendr gpu remove` deletes the image.

## Render on the cloud

```bash
rendr render ~/path/to/scene.blend          # checks the scene, shows the plan and a rough cost; starts nothing
rendr render ~/path/to/scene.blend --yes    # renders, downloading the results to renders/<scene>/ beside the .blend
rendr job <id>                              # progress of a job started with --no-wait; --wait follows it
```

rendr packs the scene (textures and other files go inside the .blend; caches, clips and image sequences
Blender can't pack are uploaded beside it), uploads it to a private S3 bucket in your account, and starts
GPU machines from the image, each rendering a run of frames. Frames download as they finish, and each
machine deletes itself when its frames are done. `--frames 1-120` and `--machines 2` override the scene's
range and rendr's choice. Job files are deleted from S3 after 7 days.

If the scene saves a video (Output › Media Type: Video), machines render PNG frames and the last one to
finish joins them into the video with Blender's own encoder, using the scene's settings and sound. Only
the video downloads. If making it fails, the frames download instead.

A machine checks for its GPU before rendering. If it can't find one, it stops and reports why rather than
let Blender render on the CPU, which would be far slower on a machine billed by the hour.

The machines have no AWS credentials. The first render adds a free S3 gateway endpoint to your default VPC,
and the bucket lets in requests through it, so machines can read the scene and write frames without
signing in.

## Use it from Claude Code or Codex

After `pnpm cli:link`, Claude Code and Codex have a `rendr` skill that teaches them the command, including
its rules: ask you before `rendr render --yes`, `rendr gpu start` or `rendr gpu setup --yes` (they cost
money), and stop the GPU when rendering is done.

The desktop app gives its chats rendr's MCP server instead, so starting the machine goes through the app's
approval card. To use the MCP server in Claude Code or Codex directly, register it once, using the absolute
path to this repo:

```bash
claude mcp add rendr -- node /path/to/rendr/packages/mcp/src/main.ts
codex mcp add rendr -- node /path/to/rendr/packages/mcp/src/main.ts
```

## Roadmap

1. Cloud speed test: one RTX PRO 6000 machine renders sample frames in EEVEE and Cycles.
2. `rendr render`: split frames across GPU machines on AWS, join them into the scene's video, download it.
3. MCP render tools, so agents can start and track renders.
4. Desktop app: render queue, gallery, credits, and handing work between Claude Code and Codex.
