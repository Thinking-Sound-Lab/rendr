#!/usr/bin/env python3
"""Request one cloud preview or resume an existing preview. Plans by default."""

import argparse
import json
from pathlib import Path
import subprocess
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("project", help="Rendr Blender project id")
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--frame", type=int, help="Shot frame number")
    action.add_argument("--run", help="Check this existing run without launching another")
    parser.add_argument("--yes", action="store_true", help="Start paid compute only after user approval")
    args = parser.parse_args()
    if args.project.startswith("-") or not args.project:
        parser.error("Supply a project id.")
    if args.run is not None and (not args.run or args.run.startswith("-") or args.yes):
        parser.error("Use --run with an existing run id and without --yes.")
    if args.frame is not None and args.frame < 0:
        parser.error("Frame must be nonnegative.")

    if args.run:
        command = ["status", args.project, "--run", args.run]
    else:
        command = ["preview", args.project, "--frame", str(args.frame)]
        if args.yes:
            command.extend(["--yes", "--no-wait"])

    process = subprocess.run(["rendr", "project", *command, "--json"], stdout=subprocess.PIPE, text=True)
    if process.returncode:
        if process.stdout:
            print(process.stdout, file=sys.stderr)
        return process.returncode
    result = json.loads(process.stdout)
    print(json.dumps(result, indent=2))
    if not args.run and not args.yes:
        print("Plan only. Confirm the rate and potential idle time before using --yes.", file=sys.stderr)
        return 0
    if result.get("action") != "preview" or result.get("projectId") != args.project:
        raise ValueError("Expected a preview run for this project.")
    run = result["runId"]
    if args.run and args.run != run:
        raise ValueError("Unexpected preview run id.")
    if not result.get("done"):
        print(f"Pending. Check again with --run {run}. Do not resubmit the frame.", file=sys.stderr)
        return 3
    if not result.get("ok") or not result.get("image"):
        raise ValueError(result.get("failure") or "Preview did not produce a file.")
    with Path(result["image"]).open("rb") as image:
        if image.read(8) != b"\x89PNG\r\n\x1a\n":
            raise ValueError("Downloaded preview is not a PNG.")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, ValueError, KeyError) as error:
        sys.exit(f"Preview check failed: {error}. Inspect rendr project status before retrying.")
