---
name: rendr-gpu
description: Use Rendr cloud GPUs to build a specific Blender asset or scene, run a user's Blender script, preview, check or render a .blend, or manage a GPU. For a complete story or finished video from a prompt use rendr-animation.
---

# Rendr GPU

Check `account_status` or `rendr whoami --json` before quoting or starting paid work. Monthly plans share credits across GPU time and managed audio. Use only listed machines and stay within the account's simultaneous GPU limit. Specify `g6.xlarge` (L4) and one machine by default. Estimate credits from total machine hours including startup and idle time, using the account's rates. Narration costs 5 credits per 600 characters, music 6 per 30 seconds and effects 1 per 5 seconds, rounded up per new clip. Cached clips are free. Stop idle machines before waiting for feedback. If credits run out, direct the user to Billing to upgrade or wait for renewal. Never buy a plan for them.

Keep the artist's chosen scene, timing, settings and output format. Use the connected rendr MCP tools or the installed CLI. If using the CLI, consult the command reference in `rendr guide` as needed. Run Blender builds and renders in the cloud. Only inspection and packing of existing local scenes use local Blender.

1. Check `account_status` or `rendr whoami`. For sign-in use `rendr login` and let the customer approve. Only the customer adds funds. Show the actual estimate and get approval before starting paid compute. Include boot and idle time. Never infer spending authority from invoking this skill.
2. For a new scene use `project_init`, then `project_exec` for Blender Python, `project_preview` for inspected frames and `project_render` for a frame range. The CLI equivalents are `rendr project init`, `exec <id> --script <path>`, `preview <id> --frame <n>` and `render <id> --frames <a>-<b>`. The CLI shows the plan first. Use `--yes --no-wait` only after approval.
3. For an existing local project, run `rendr check <file.blend>`. For edits, use `rendr project init --from <file.blend> --yes` on an authorized upload. For a multi-machine render, show `rendr render <file.blend> --machines <n>` first, then add `--yes --no-wait` after approval. Use a measured test when appropriate. Only independent frame ranges can use separate machines. A cloud project uses one machine. Never pick a new GPU type on capacity failure without the user's choice.
4. Track the returned ids. Use `project_status` or `rendr project status <id> --run <run>` for each project step and `rendr job <id>` for a render job. Poll existing work before retrying. Confirm the output actually downloaded and inspect the result. Pull the editable scene on request with `project_pull` to a new path, subject to asset rights.
5. Stop the project's machine with `project_stop` or `rendr project stop <id>` on completion, interruption or a pause for feedback. Cancelling a project run alone leaves its machine on. A plain `gpu_start` machine is separate and unnecessary for project work. Stop a plain machine you started with `gpu_stop`. Leave unrelated machines alone.
