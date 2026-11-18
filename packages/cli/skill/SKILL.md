---
name: rendr
description: >-
  Check Blender scenes before a cloud render and switch rendr's cloud GPU machine (AWS) on and off with the
  `rendr` command. Use when a task involves rendering a .blend file on a cloud GPU, checking whether a scene
  will render in the cloud, or starting, stopping or setting up the GPU machine.
---

# rendr

`rendr` is a command on PATH. It never prompts, prints text (or JSON with `--json`, with progress on stderr),
and exits 0 when done, 1 when something failed or isn't ready (the message says what to do), 2 on wrong usage.

## Check a scene

```bash
rendr check path/to/scene.blend          # exit 1: something must be fixed before a cloud render
rendr check path/to/scene.blend --json   # issues, scene facts, cost and time estimate
```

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

- `rendr gpu start` and `rendr gpu setup --yes` cost money. Ask the user before running either, and say the
  price. `rendr gpu status`, `rendr gpu setup` (without --yes) and `rendr gpu stop` are free.
- Run `rendr gpu stop` as soon as the rendering is done. The machine also switches itself off after 15 minutes
  without a render and after 6 hours in total.
- Only run `rendr gpu remove --yes` when the user asked to delete the image.
- Setup takes about 25 minutes, longer than a shell command may run. Use `--no-wait`, then check every few
  minutes with `rendr gpu status`, which also moves setup on to its next step.
- When a command says to sign in, ask the user to run the `aws sso login` command it shows. Don't try to
  sign in yourself.
