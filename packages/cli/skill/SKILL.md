---
name: rendr
description: >-
  Build a Blender scene on a cloud computer and render it on cloud GPUs (AWS), with the `rendr` command.
  Use when Claude or ChatGPT should create a .blend, run Blender Python, preview a frame, render in the
  cloud, run an open source model, or train a LoRA. Never run Blender on the local computer.
---

# rendr

`rendr` is a command on PATH. It never prompts, prints text (or JSON with `--json`, with progress on stderr),
and exits 0 when done, 1 when something failed or isn't ready (the message says what to do), 2 on wrong usage.

Never run Blender on this computer (`blender`, `blender -b`, or a local bpy script). The scene lives in the
cloud as one .blend. A small CPU machine runs Blender to build it. The same GPU image is used for the final
render, for an open source model, and for training a LoRA.

## Build the scene

A project is one `.blend` in rendr's storage. `rendr project status` prints its key (`projects/<id>/scene.blend`).
Headless Blender starts with factory settings and no add-ons. The machine switches itself off when the step ends.

```bash
rendr project init                          # what it would start and what it costs. Starts nothing
rendr project init --yes --no-wait          # create the project and an empty scene
rendr project status <id>                   # until it says the scene is saved
rendr project exec <id> --script shot.py --yes --no-wait   # run bpy, save the scene, print Blender's output
rendr project status <id>                   # the output, and that the scene was saved
rendr project preview <id> --yes --no-wait  # one PNG frame. --frame <n> picks the frame
rendr project pull <id> --out scene.blend   # download the scene, then check and render it
```

Write `shot.py` as ordinary Blender Python (`import bpy`). rendr runs it against the project's scene and saves
afterwards. A preview always renders as Cycles on the CPU, at most 32 samples, because the machine has no GPU
and EEVEE cannot render there. That is only for the frame: the saved scene's engine is left as it is. Don't
start another `exec` or `preview` while `rendr project status` says a run is still going; rendr refuses it and
names that run. Pull the scene before `rendr check` and `rendr render`: those commands take a local file.

`init`, `exec` and `preview` wait up to 90 seconds. A scene takes longer: use `--no-wait`, then `rendr project
status <id>` until it is done. Add `--json` when you want the project id, the scene key and the preview path as JSON.

## A model, or a LoRA

These use the GPU image, not the CPU machine. `rendr gpu setup` installs PyTorch, `/opt/rendr/model-runner` and
`/opt/rendr/lora-train` on that image. `model run` loads a Hugging Face text-to-image model and writes
`output.png` on the job. `lora train` uploads a local dataset (or the machine fetches an https address),
fine-tunes a short LoRA of `stable-diffusion-v1-5/stable-diffusion-v1-5` (400 steps), and writes the adapter
under `weights/` on the job. The machine shuts itself down when the job ends.

Both cost GPU time for as long as the machine is on. Ask the user, then pass `--yes`. Without `--yes` they
only print the plan and upload nothing.

A model that is not text-to-image, that Hugging Face gates, or that does not fit in GPU memory fails, and the
job says why. An image built before the runner was added reports that the program is missing: run
`rendr gpu setup` again (remove the old image first when setup says it already exists).

```bash
rendr model run --model org/model --prompt "a red cube"          # the plan. Starts nothing
rendr model run --model org/model --prompt "a red cube" --yes --no-wait
rendr model status <id>                                          # until it says output.png is on the job
rendr lora train --name style --data ./images                    # the plan. The dataset is not uploaded yet
rendr lora train --name style --data ./images --yes --no-wait    # uploads the dataset, trains, shuts the machine down
rendr lora status <id>                                           # until it says the weights are under weights/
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

rendr keeps an image with Blender, PyTorch, the model runner and the LoRA trainer installed. `start` makes a fresh GPU machine from it (RTX PRO 6000, about
$3.36/hour while on); `stop` deletes the machine. Between renders only the image is kept.

```bash
rendr gpu status            # off/starting/running, time and cost of this run, setup progress. Free
rendr gpu start             # start a machine; waits up to 90 s, then reports "starting"
rendr gpu stop              # delete the machine; free, safe when already off
rendr gpu setup             # what setup would create and cost; creates nothing
rendr gpu setup --yes --no-wait   # make the image; runs ~50 min in AWS by itself (Blender and PyTorch)
rendr gpu remove --yes      # delete the image and any machine
```

## Rules

- `rendr project init --yes`, `rendr project exec --yes` and `rendr project preview --yes` start a CPU machine
  (about $0.08/hour). `rendr model run --yes`, `rendr lora train --yes`, `rendr render --yes` (with or without
  `--test`), `rendr gpu start` and `rendr gpu setup --yes` start a GPU or build its image. Ask the user before
  any of them, and say the cost the plan shows. For a render, say whether that cost is measured or a guess.
  Without --yes, `rendr project`, `rendr model`, `rendr lora`, `rendr render` and `rendr gpu setup` are free,
  and so are `rendr check`, `rendr job`, `rendr project status`, `rendr project pull`, `rendr gpu status` and `rendr gpu stop`.
- Never run Blender on this computer. Build the scene with `rendr project`, then `rendr project pull`, then
  `rendr check` and `rendr render`.
- Run `rendr check` first and fix what it reports before rendering. A render takes longer than a shell
  command may run: use `--no-wait`, then `rendr job <id>` every few minutes until it says done.
- Run `rendr gpu stop` as soon as the rendering is done. The machine also switches itself off after 15 minutes
  without a render and after 6 hours in total.
- Only run `rendr gpu remove --yes` when the user asked to delete the image.
- Setup takes about 50 minutes, longer than a shell command may run. Use `--no-wait`, then check every few
  minutes with `rendr gpu status`, which also moves setup on to its next step.
- When a command says to sign in, ask the user to run the `aws sso login` command it shows. Don't try to
  sign in yourself.
