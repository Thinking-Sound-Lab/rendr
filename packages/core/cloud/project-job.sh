#!/bin/bash
# A rendr cloud project's GPU machine, booted from rendr's image. rendr fills in {{...}} and passes this script
# as EC2 user data, so it runs once, as root, when the machine boots. The machine has no cloud credentials: it
# reaches the project over a private route from its network. It then does each step rendr records for it, one
# at a time, keeping the scene on its own disk between them. The image's idle timer switches it off, which
# deletes it, after its idle minutes without a step; rendr starts another for the next one. The layout under
# PROJECT_URL is a contract with src/project/projects.ts:
#   project.json                 the project; its latestRun is the step to do, and its sceneDir the scene's folder in
#                                the project's files ("" or absent: their top)
#   scene.blend                  the project's one scene, written by init (or uploaded from the user's computer by
#                                `rendr project init --from`) and replaced by each successful exec, with every file it
#                                uses packed in, except the project's files
#   files.json                   {"files": {"<path>": {"size", "sha256"}}}: the files uploaded to the project, by their
#                                path from the top of its files, each listed by rendr once it's in files/. A step puts
#                                each in its folder at <path> and the scene in <sceneDir>, so the scene's relative paths
#                                find them; it downloads one again when its sha256 changed or the copy here did, and
#                                deletes those no longer listed
#   files/<path>                 each of them
#   machine/project-machine.py   cloud/project-machine.py, this machine's program, put by rendr when it starts one
#   machine/render-blender.py    cloud/render-blender.py, the Blender side of previews and renders, put likewise
#   machines/<machine>.json      {"idleMinutes", "maxHours"}: the limits its image keeps, put as it starts
#   machines/<machine>.log       this script's log, put after each step
#   runs/<run>/run.json          the step: its action, and machineId, which must be this machine's. An init with
#                                "from" is an upload from the user's computer: no machine does it, and rendr writes its
#                                status ("uploading", then "done" or "failed <reason>")
#   runs/<run>/status            "running", then "done" or "failed <reason>"
#   runs/<run>/stdout            what rendr noticed (lines starting "rendr: "), then the end of what Blender printed
#   runs/<run>/notes             what rendr noticed, put as each is noticed, so status shows it while the run goes
#   runs/<run>/cancel            put by rendr to stop the step
#   runs/<run>/script.py         exec: the bpy the agent sent
#   runs/<run>/preview.png       preview: one frame, rendered on the GPU
#   runs/<run>/render.json       render: {"start", "end", "step", "video"}, once Blender knows them
#   runs/<run>/frames/<frame>    render: each frame, as soon as it's written
#   runs/<run>/video.status, video.log, video/<file>   render of a scene that saves a video
set -uo pipefail

PROJECT_URL="{{PROJECT_URL}}"

systemctl start rendr-scratch.service || /usr/local/sbin/rendr-scratch

# The program is in storage, not here: EC2 caps this script at 16 KB.
if curl -sf --retry 5 --retry-all-errors -o /opt/rendr-project.py "$PROJECT_URL/machine/project-machine.py"; then
  python3 /opt/rendr-project.py "$PROJECT_URL" >/var/log/rendr-project.log 2>&1
else
  echo "couldn't download machine/project-machine.py" >/var/log/rendr-project.log
fi
# Only a crash gets here: keep its log, and switch off rather than wait for the idle timer.
curl -s --retry 3 -T /var/log/rendr-project.log "$PROJECT_URL/machines/crashed.log" || true
shutdown -h now
