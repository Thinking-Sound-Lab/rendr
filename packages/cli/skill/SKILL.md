---
name: rendr
description: >-
  Render Blender scenes on cloud GPUs (AWS) and check them first, with the `rendr` command. Use when a task
  involves rendering a .blend file in the cloud, checking whether a scene will render there, following or
  cancelling a render job, or starting, stopping or setting up rendr's GPU machine.
---

# rendr

`rendr` is a command on PATH. It never prompts, prints text (or JSON with `--json`, with progress on stderr),
and exits 0 when done, 1 when something failed or isn't ready (the message says what to do), 2 on wrong usage.

## Check a scene

```bash
rendr check path/to/scene.blend          # exit 1: something must be fixed before a cloud render
rendr check path/to/scene.blend --json   # issues, scene facts, cost and time estimate
```

## Render on cloud GPUs

```bash
rendr render scene.blend                     # check it, show the plan and its cost. Starts nothing. Free
rendr render scene.blend --test --yes --no-wait   # time 4 of its frames on one machine (a few minutes, under $1)
rendr render scene.blend --yes --no-wait     # start rendering; prints the job id
rendr job <id>                               # download what's ready, show each machine's progress
rendr job <id> --cancel                      # delete the job's machines
```

Frames download to `renders/<scene name>/` beside the .blend (`--out` to change). Machines delete themselves
when their frames are done. `--frames 1-120` and `--machines 2` override the defaults. If AWS has fewer
machines free than planned, the render starts on the ones it has, which share the frames.

The plan's cost is a guessed range until a render of the scene has timed its frames ("nothing has timed this
scene yet"); after that it's one measured figure. Times hold for the same file and settings (engine, resolution,
samples): change them and the cost is a guess again. Before a long render of an untimed scene, offer the
test. Once `rendr job <id>` says it's done, `rendr render scene.blend` shows the measured cost. Don't make up
your own estimate.

If the scene saves a video (Output › Media Type: Video), the last machine to finish joins the frames into
it with the scene's own encoding settings and sound, and only the video downloads; if that fails, the
frames download instead. `rendr check` warns when the scene has sound the output would drop.

## The GPU machine

rendr keeps an image with Blender installed. `start` makes a fresh GPU machine from it (RTX PRO 6000, about
$3.36/hour while on); `stop` deletes the machine. Between renders only the image is kept.

```bash
rendr gpu status            # off/starting/running, time and cost of this run, setup progress. Free
rendr gpu start             # start a machine; waits up to 90 s, then reports "starting"
rendr gpu stop              # delete the machine; free, safe when already off
rendr gpu setup             # what setup would create and cost; creates nothing
rendr gpu setup --yes --no-wait   # make the image; runs ~25 min in AWS by itself
rendr gpu remove --yes      # delete the image and any machine
```

## Rules

- `rendr render --yes` (with or without `--test`), `rendr gpu start` and `rendr gpu setup --yes` cost money.
  Ask the user before running any of them, and say the cost the plan shows, and whether it's measured or a guess. Without --yes, `rendr render` and `rendr gpu setup` are free,
  and so are `rendr check`, `rendr job`, `rendr gpu status` and `rendr gpu stop`.
- Run `rendr check` first and fix what it reports before rendering. A render takes longer than a shell
  command may run: use `--no-wait`, then `rendr job <id>` every few minutes until it says done.
- Run `rendr gpu stop` as soon as the rendering is done. The machine also switches itself off after 15 minutes
  without a render and after 6 hours in total.
- Only run `rendr gpu remove --yes` when the user asked to delete the image.
- Setup takes about 25 minutes, longer than a shell command may run. Use `--no-wait`, then check every few
  minutes with `rendr gpu status`, which also moves setup on to its next step.
- When a command says to sign in, ask the user to run the `aws sso login` command it shows. Don't try to
  sign in yourself.
