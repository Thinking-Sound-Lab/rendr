#!/bin/bash
# A GPU job that is not a Blender render: run an open source model, or train a LoRA. rendr fills in the
# {{...}} values and passes this script as EC2 user data. The machine boots from rendr's GPU image, which
# has PyTorch and the programs at /opt/rendr/model-runner and /opt/rendr/lora-train. This script runs
# whichever the job names, with the model id and prompt or the LoRA name from task.json, then switches
# the machine off. An image built before those programs existed records that and switches off too.
# The layout under TASK_URL is a contract with src/project/tasks.ts:
#   task.json      what rendr asked for
#   dataset/...    LoRA only: files rendr uploaded. An https dataset is fetched from task.json instead
#   status         "running", then "done" or "failed <reason>"
#   log            what the runner printed
#   machine.log    this script's own log
#   output.png     model run: the image the runner wrote
#   weights/       LoRA train: the adapter the trainer wrote
set -uo pipefail

TASK_URL="{{TASK_URL}}"
KIND="{{KIND}}"

touch /run/rendr-busy

cat > /opt/rendr-task.py <<'PYTHON'
"""Runs the model runner or the LoRA trainer, and always records how it ended."""
import json
import os
import subprocess
import sys
import traceback
import urllib.error
import urllib.request

task_url, kind = sys.argv[1:3]
RUNNERS = {"model": "/opt/rendr/model-runner", "lora": "/opt/rendr/lora-train"}
MISSING = {
    "model": "the GPU image has no model runner. Run `rendr gpu setup` again so the image includes /opt/rendr/model-runner",
    "lora": "the GPU image has no LoRA trainer. Run `rendr gpu setup` again so the image includes /opt/rendr/lora-train",
}


def call(method, key, data=None):
    last = None
    for attempt in range(6):
        try:
            request = urllib.request.Request(f"{task_url}/{key}", data=data, method=method)
            with urllib.request.urlopen(request, timeout=120) as response:
                return response.read()
        except Exception as error:
            last = error
            if isinstance(error, urllib.error.HTTPError) and error.code < 500:
                break
        import time
        time.sleep(2**attempt)
    raise last


def put(key, data):
    call("PUT", key, data)


try:
    put("status", b"running")
    runner = RUNNERS.get(kind)
    if runner is None:
        reason = f"unknown job {kind}"
    elif not os.path.isfile(runner):
        reason = MISSING[kind]
    else:
        record = json.loads(call("GET", "task.json"))
        if kind == "model":
            command = [runner, task_url, record["model"], record["prompt"]]
        else:
            command = [runner, task_url, record["name"]]
        result = subprocess.run(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        put("log", result.stdout[-32_000:])
        if result.returncode == 0:
            reason = None
        else:
            tail = result.stdout.decode("utf-8", "replace").strip().splitlines()
            detail = tail[-1].strip()[:300] if tail else ""
            reason = f"{os.path.basename(runner)} stopped with code {result.returncode}"
            if detail:
                reason = f"{reason}: {detail}"
    put("status", (f"failed {reason}" if reason else "done").encode())
except Exception as error:
    traceback.print_exc()
    try:
        put("status", f"failed {error}".encode())
    except Exception:
        traceback.print_exc()
PYTHON

python3 /opt/rendr-task.py "$TASK_URL" "$KIND" >/var/log/rendr-task.log 2>&1
curl -s --retry 3 -T /var/log/rendr-task.log "$TASK_URL/machine.log" || true
shutdown -h now
