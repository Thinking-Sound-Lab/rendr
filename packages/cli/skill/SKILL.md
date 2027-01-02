---
name: rendr
description: >-
  General Rendr account, setup, sign-in, update and CLI reference. Use rendr-gpu for specific Blender builds
  and renders, rendr-animation for end-to-end 3D video production, or stickman for story Shorts with
  flat ink-drawn people in a 3D world. To edit a video someone filmed of themselves talking, use cobalt-reels,
  crimson-studio-reels or cutalike.
---

# rendr

For a full 3D video from a prompt, follow `rendr guide animation`. For a specific asset, scene or render, follow `rendr guide gpu`.

To edit a talking-head video the user filmed, use one of the video editing skills. They run on the user's computer, need no
Blender, GPU or credits, and never invent footage of the user:

- `cobalt-reels`: a tutorial or explainer, with a demo above the presenter and numbered chapter cards.
- `crimson-studio-reels`: a dark studio look with big kinetic type, statistics and screenshots.
- `cutalike`: the editing style of a reference reel the user gives, shot for shot, with their own footage.

`rendr` is a command on PATH. It never prompts, prints text (or JSON with `--json`, with progress on stderr),
and exits 0 when done, 1 when something failed or isn't ready (the message says what to do), 2 on wrong usage.

## Sign in

Check `account_status` or `rendr whoami --json` before quoting or starting paid work. Monthly plans share credits across GPU time and managed audio. Use only listed machines and stay within the account's simultaneous GPU limit. Specify `g6.xlarge` (L4) and one machine by default. Estimate from total machine hours including startup and idle time, using the account's rates. Audio is charged per new clip, rounded up. Cached clips are free. Quote GPU time and audio in the account's own units, never a mix. On a monthly plan both use credits, with narration at 5 credits per 600 characters, music at 6 per 30 seconds and effects at 1 per 5 seconds. A prepaid account pays for both in dollars, with narration at $0.10 per 600 characters, music at $0.12 per 30 seconds and effects at $0.02 per 5 seconds. Stop idle machines before waiting for feedback. If credits run out, direct the user to Billing to upgrade or wait for renewal. Never buy a plan for them.

Prepaid accounts use dollar prices and need $10 to start. Only users can manage billing. If it isn't signed in:

```bash
rendr login     # opens the sign-in page in the user's browser and waits up to 90 s for them to approve it
rendr whoami    # the account and its balance
```

If `rendr login` prints a link instead of opening the browser, or stops waiting, show the user the link and the code
it prints, and run `rendr login` again once they say they've approved it. It carries on with the same code. A new
account chooses a monthly plan on the website before it can approve a sign-in; if the code runs out meanwhile (after
10 minutes), run `rendr login` again for a new one. Never ask
the user for a password or key: the sign-in page is the only way in. `rendr logout` signs this computer out.

When rendr says a newer version is out, run `rendr update`, then carry on. If a command says this rendr is too old,
run `rendr update` and run the command again. If `rendr update` says it's still updating (a slow download carries on
by itself), run it again in a minute. A skill change reaches you in the next chat; `rendr guide` prints the
current one now.

Never run Blender on this computer yourself (`blender`, `blender -b`, or a local bpy script). The scene lives in
the cloud as one .blend. The project's GPU machine builds it, previews it and renders it. There is one
exception: a rendr-animation film the user chose to build on this computer. That skill asks, then runs every step
through its `scripts/local-blender.py`. (A stickman Short needs no Blender: it's drawn in this computer's browser.)

## Build the scene

A project is one `.blend` in rendr's storage. `rendr project status` prints its key (`projects/<id>/scene.blend`).
Every step runs on the project's GPU machine. The first step starts it, which takes a few minutes; it stays on, so
the next steps start at once, and switches itself off after 15 minutes without one. It's charged to the user's balance
the whole time it's on (the plan shows the price), so run `rendr project stop <id>` when you're done for now. Each step is a fresh
headless Blender with factory settings and no add-ons, on the scene the last step saved.

```bash
rendr project init                          # what it would start and what it costs. Starts nothing
rendr project init --yes --no-wait          # create the project, start its machine, save an empty scene
rendr project status <id>                   # until it says the scene is saved
rendr project exec <id> --script shot.py --yes   # run bpy, save the scene, print Blender's output
rendr project preview <id> --yes            # one PNG frame on the GPU. --frame <n> picks the frame
rendr project render <id> --frames 1-3 --yes     # a few frames first, to see how long one takes
rendr project render <id> --yes --no-wait   # the whole range; then rendr project status <id> --out renders/
rendr project cancel <id>                   # stop a run that hangs or isn't wanted; the machine stays on
rendr project stop <id>                     # switch the machine off now. The scene is kept
```

Write `shot.py` as ordinary Blender Python (`import bpy`). rendr runs it against the project's scene and saves
afterwards. Files the script loads from the machine's disk (a texture or HDRI it downloaded) are packed into the
saved scene, because a later machine won't have this one's disk; Blender's output names any it couldn't pack. The
project's uploaded files (below) aren't packed: every machine has them. Lines starting `rendr:` are what rendr noticed,
like files the scene uses that the machine doesn't have; status shows them while a render is still going. A
preview and a render use the scene's own engine on the GPU (a preview at most 128 Cycles samples) and don't change
the saved scene. A render uploads each frame as it's written; `rendr project status <id> --out <folder>` downloads
them, or just the video if the scene saves one. Don't start another step while `rendr project status` says a run is
still going; rendr refuses it and names that run. If a run hangs (a script that never returns), `rendr project
cancel <id>` stops it. If `init` failed, `exec` says so: `rendr project init <id> --yes` makes that project's scene
again. `rendr project pull <id> --out scene.blend` downloads the scene.

## Start from files on this computer

When the user already has a .blend, or assets the scene needs (characters, props, sets, textures, HDRIs), start from
them. Don't rebuild them.

```bash
rendr project init --from shot.blend                  # what it would upload. Starts nothing
rendr project init --from shot.blend --yes            # the scene and every file it uses. Starts no machine
rendr project upload <id> ~/assets/dog.blend --to ../assets   # more files, for scripts to link or append
rendr project files <id>                              # what the project has; --remove <path> takes some out
```

`init --from` opens the scene in this computer's Blender, headless with its scripts off, only to read it: it finds
every file the scene uses (linked .blend files, textures, caches) and uploads them with it, at their paths relative to
the scene's folder, so `//../assets/mia.blend` works too. Files further away, and full paths, are put under `outside/`,
and the uploaded copy of the scene points at them; the user's file isn't changed. It refuses a scene saved by a newer
Blender than the cloud's, and names what it can't fix: files missing on this computer, and full paths inside a linked
.blend. Show those to the user.

Each step's Blender has the project's files at their paths. A script links or appends one by its path relative to the
scene's folder: `bpy.data.libraries.load("//../assets/dog.blend", link=True, relative=True)`. They stay separate
files, so a new version uploaded later is what the next step uses, and a script's changes to one don't last (save it
under another name). `upload` leaves out hidden files, .blend1 backups and the project's own scene, and doesn't send
files the project already has. Uploads stop before 90 seconds and say what's left: run the same command again until
nothing is. If a step says the scene uses files that aren't on the machine, upload them at those paths.

Steps wait up to 90 seconds. The first one, and a long render, take longer: use `--no-wait`, then `rendr project
status <id>` until it is done. Add `--json` when you want the project id, the scene key and the paths as JSON.

## A model, or a LoRA

These use the GPU image. The image does not include PyTorch, a model runner
(`/opt/rendr/model-runner`) or a LoRA trainer (`/opt/rendr/lora-train`) yet, so rendr refuses `--yes` and
starts nothing. Tell the user rendr can't run models or train LoRAs yet.

```bash
rendr model run --model org/model --prompt "a red cube"          # the plan. Starts nothing
rendr model status <id>                                          # and rendr model cancel <id>
rendr lora train --name style --data ./images                    # the dataset is not uploaded
rendr lora status <id>                                           # and rendr lora cancel <id>
```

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
when their frames are done. `--frames 1-120` and `--machines 2` override the defaults. If fewer machines
are free than planned (or the account's limit of machines at once is reached), the render starts on the ones it has,
which share the frames.

The plan's cost is a guessed range until a render of the scene has timed its frames ("nothing has timed this
scene yet"); after that it's one measured figure. Times hold for the same file and settings (engine, resolution,
samples): change them and the cost is a guess again. Before a long render of an untimed scene, offer the
test. Once `rendr job <id>` says it's done, `rendr render scene.blend` shows the measured cost. Don't make up
your own estimate.

If the scene saves a video (Output › Media Type: Video), the last machine to finish joins the frames into
it with the scene's own encoding settings and sound, and only the video downloads; if that fails, the
frames download instead. `rendr check` warns when the scene has sound the output would drop.

## The GPU machine

A plain GPU machine of the user's own, with Blender installed (RTX PRO 6000, $5.05/hour while on, from their balance);
`stop` deletes it.

```bash
rendr gpu status            # off/starting/running, time and cost of this run. Free
rendr gpu start             # start a machine; waits up to 90 s, then reports "starting"
rendr gpu stop              # delete the machine; free, safe when already off
```

`rendr gpu setup` and `rendr gpu remove` are for rendr's own admin, who makes the image every machine starts from.
Don't run them for a user.

## Rules

- `rendr project ... --yes` starts or uses the project's GPU machine, charged to the user's balance while it's on.
  `rendr render --yes` (with or without `--test`) and `rendr gpu start` start GPU machines. Ask the user before
  starting any of them, and say the cost the plan shows; once the user has agreed to work on a project, its next steps
  don't need asking again. For a render, say whether its cost is measured or a guess. Without --yes, `rendr project`,
  `rendr model`, `rendr lora` and `rendr render` are free, and so are `rendr check`, `rendr job`, `rendr whoami`,
  `rendr project status`, `rendr project pull`, `rendr gpu status` and `rendr gpu stop`. `rendr project init --from
  <file> --yes` and `rendr project upload` start no machine, but they send the user's files to rendr's cloud storage:
  ask before uploading files the user didn't name. Cancelling and stopping (`rendr project cancel`, `rendr project stop`,
  `rendr job <id> --cancel`, `rendr model cancel`, `rendr lora cancel`) are free and stop spending.
- Run `rendr project stop <id>` when the user is done with a project for now, rather than leave the machine on
  until its idle timer.
- Check the balance and plan before asking to start. A machine switches off when funds run out.
- When rendr says there are no free machines of a GPU type (or that it isn't offered), it lists the other GPU types it
  can use, with their prices. Show the user that list and ask which to use, or whether to wait and try again; don't
  pick for them. Then run the same command with `--machine <type>`. A project keeps the type it was given for its
  next steps.
- Never run Blender on this computer yourself, except for a rendr-animation film the user chose to build here (see
  that skill). Build, preview and render a scene with `rendr project`. A `.blend`
  that's already on this computer becomes a project's scene with `rendr project init --from`, or renders with
  `rendr check` and `rendr render`, which open it in this computer's Blender, headless and with its scripts off, only
  to inspect and pack it.
- Run `rendr check` first and fix what it reports before rendering. A render takes longer than a shell
  command may run: use `--no-wait`, then `rendr job <id>` every few minutes until it says done.
- Run `rendr gpu stop` as soon as the rendering is done. The machine also switches itself off after 15 minutes
  without a render and after 6 hours in total.
- When rendr says its GPUs are being updated, wait a few minutes and try again; there's nothing to fix.
- When a command says to sign in, run `rendr login` as the Sign in section says. The user never needs an AWS login
  or any other cloud account: rendr's own cloud does the work.
