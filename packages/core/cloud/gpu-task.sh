#!/bin/bash
# A GPU job that is not a Blender render: run an open source model, or train a LoRA. rendr fills in the
# {{...}} values and passes this script as EC2 user data. The machine boots from rendr's GPU image, which
# has Blender but not PyTorch, a model runner, or a LoRA trainer. Those would be executables at
# /opt/rendr/model-runner and /opt/rendr/lora-train; this script runs whichever the job names, or records
# that it is missing, then switches the machine off. The layout under TASK_URL is a contract with
# src/project/tasks.ts:
#   task.json    what rendr asked for
#   status       "running", then "done" or "failed <reason>"
#   machine.log  this script's own log
set -uo pipefail

TASK_URL="{{TASK_URL}}"
KIND="{{KIND}}"

touch /run/rendr-busy

cat > /opt/rendr-task.py <<'PYTHON'
"""Runs the model runner or the LoRA trainer when the image has one, and always records how it ended."""
import os
import subprocess
import sys
import traceback
import urllib.error
import urllib.request

task_url, kind = sys.argv[1:3]
RUNNERS = {"model": "/opt/rendr/model-runner", "lora": "/opt/rendr/lora-train"}
MISSING = {
    "model": "the GPU image has no model runner yet (PyTorch and a model runner are not installed)",
    "lora": "the GPU image has no LoRA trainer yet (PyTorch and a trainer are not installed)",
}


def put(key, data):
    last = None
    for attempt in range(6):
        try:
            request = urllib.request.Request(f"{task_url}/{key}", data=data, method="PUT")
            with urllib.request.urlopen(request, timeout=120):
                return
        except Exception as error:
            last = error
            if isinstance(error, urllib.error.HTTPError) and error.code < 500:
                break
        import time
        time.sleep(2**attempt)
    raise last


try:
    put("status", b"running")
    runner = RUNNERS.get(kind)
    if runner is None:
        reason = f"unknown job {kind}"
    elif not os.path.isfile(runner):
        reason = MISSING[kind]
    else:
        result = subprocess.run([runner, task_url], stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        put("log", result.stdout[-32_000:])
        reason = None if result.returncode == 0 else f"{runner} stopped with code {result.returncode}"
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
