# Blender on the user's computer

Read this when the production's setup line says `blender=local`. The user chose to build and render with their own Blender. Nothing is charged and no rendr machine starts. The scene, its assets and the frames stay on their computer. Every scene step runs through [local-blender.py](../scripts/local-blender.py) with the system `python3`, from the skill directory, on files in the production folder.

## Steps

Each step is a fresh headless Blender with factory settings, no add-ons and no scripts saved in the scene, as on a rendr project machine. The skill's Blender scripts work unchanged.

| In rendr's cloud | On the user's computer |
| --- | --- |
| Check `account_status` before a GPU step | `python3 scripts/local-blender.py check`, once, at setup |
| `project_init` | `python3 scripts/local-blender.py init 04_visuals/blender/scene-v001.blend` |
| `project_upload`, `init --from` | Nothing to upload. Keep assets inside the production folder |
| `project_exec` | `python3 scripts/local-blender.py exec SCENE --script build.py --out NEXT_VERSION.blend` |
| `project_exec` with [validate-scene.py](../scripts/validate-scene.py) | `exec SCENE --script scripts/validate-scene.py --no-save` |
| `project_preview` | `still SCENE --frame 24 --out 07_qa/shot-03/f024.png` |
| `project_render` | `render SCENE --frames 1-120 --out 04_visuals/frames/v1` |
| `project_status`, `download_file` | Not needed. The files are already in the production folder |
| `project_cancel`, `project_stop` | Stop the helper's process. Nothing keeps running or charging |

`exec` saves only when the script finishes without an error. Give `--out` a new version name for each change so the approved scene stays intact. Without `--out` it saves over SCENE, and Blender keeps the previous file as `SCENE.blend1`. Add `--log FILE` to any step to keep Blender's full output.

## Check the computer first

`check` reports where Blender is, its version, whether Cycles found a GPU and whether MPFB is installed.

- **No Blender found.** Ask the user to install Blender from blender.org or set `RENDR_BLENDER` to its executable. Otherwise offer rendr's cloud. Install nothing yourself without their agreement.
- **No GPU for Cycles.** Cycles renders on the CPU, many times slower. Tell the user. Suggest Eevee for the look, or rendr's cloud for the final render.
- **No MPFB, and the film has people.** Building humans needs MPFB in their Blender. Ask them to add it from Blender's Get Extensions preferences. Otherwise build the cast in rendr's cloud with their approval, or use a cleared rigged character.
- **Blender newer than rendr's cloud.** `rendr project init --from` refuses the scene. Mention this only if the user may move the film to the cloud later.

## Paths and files

Keep the scene and every asset it uses inside the production folder. Load assets by paths relative to the scene, such as `//../assets/key.blend` and `//cast/Rowan`. Put a prepared actor folder at `cast/<name>` beside the scene for [build-human.py](../scripts/build-human.py), in place of `project_upload`. Files a script downloads stay where it saved them, so keep downloads inside the production folder too. The scene then moves intact to another computer or to rendr's cloud.

These scripts run with the user's own permissions on their computer. Run only scripts you wrote or have read. Keep their reads and writes inside the production folder. Never enable scripts saved in a downloaded .blend. The helper keeps them off.

## Previews and renders

`still` renders one frame without changing the scene. Cycles is capped at 128 samples, as in a cloud preview. With Cycles, the helper uses the computer's GPU: Metal on a Mac, OptiX, CUDA or HIP elsewhere. Eevee and Workbench use the GPU Blender opened.

`render` writes frames named as the cloud names them (`0001.png`). A scene set to save a video renders PNG frames instead, because the edit is made from frames. A rerun skips frames already in the folder. If a render stops, run the same command again to carry on.

Shell tools stop a command after a few minutes. Before a render:

- Time the heaviest frame at full quality with `render`, alone and in a folder of its own, such as `render SCENE --frames 72-72 --out 07_qa/timing-v003`. A rerun skips frames already in its folder, and `still` caps Cycles' samples, so neither times it. The summary says how long the frame took.
- Multiply by the frame count and tell the user how long the render will take. Their computer is busy and warm meanwhile and must not sleep.
- For a short render, run frame ranges that each finish inside the shell's limit, such as `--frames 1-24`, then `25-48`.
- For a long render, start it in the background with `--log`. The log gets Blender's output as it happens, then the helper's own last line. Check the frames folder and the log until a line starting `Rendered` or `Stopped` appears. Leave the user's other programs alone.
- To stop a render, stop the helper's process. Its Blender stops with it.

Never assume a render finished. The last line says `Rendered N of M frames` and how long the frames rendered took, and the exit code is 0 only when every frame is there. Inspect frames from each shot before Post-Production.

## Moving between the computer and the cloud

The choice can change mid-film when the user asks.

- **To rendr's cloud:** `rendr project init --from SCENE --yes` uploads the scene and every file it uses. Get spending approval as usual before the first cloud step.
- **Back to the computer:** `rendr project pull <id> --out SCENE` downloads the cloud scene. Stop the project's machine.

The brief can't be edited, so record the move and the new scene location in the next handoff, and give them to the specialist. Approved work stays approved. Recheck one preview in the new place before continuing.
