"""Analyze a local reference on a 30 fps clock and save numbered half-second samples."""

import argparse
import csv
import subprocess as sp
from pathlib import Path

import cv2 as cv
import numpy as np


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("output", type=Path, help="New analysis directory")
    a = p.parse_args()
    a.output.mkdir(parents=True, exist_ok=False)
    cv.setNumThreads(2)
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-v",
        "error",
        "-xerror",
        "-i",
        str(a.source),
        "-an",
        "-vf",
        "fps=30,scale=180:320:force_original_aspect_ratio=decrease,pad=180:320:(ow-iw)/2:(oh-ih)/2",
        "-pix_fmt",
        "bgr24",
        "-f",
        "rawvideo",
        "-",
    ]
    points = np.mgrid[16:168:16, 16:312:16].reshape(2, -1).T.astype("f").copy()
    count = 0
    with (
        sp.Popen(cmd, stdout=sp.PIPE) as src,
        (a.output / "frames.csv").open("w", newline="") as f,
    ):
        w = csv.writer(f)
        w.writerow(
            [
                "frame",
                "seconds",
                "mean_abs_change",
                "luma",
                "p05",
                "p50",
                "p95",
                "white_fraction",
                "scale",
                "dx",
                "dy",
            ]
        )
        prev = None
        sheet = np.zeros((1600, 1440, 3), np.uint8)
        while True:
            b = src.stdout.read(180 * 320 * 3)
            if not b:
                break
            im = np.frombuffer(b, np.uint8).reshape(320, 180, 3).copy()
            gray = cv.cvtColor(im, cv.COLOR_BGR2GRAY)
            if prev is None:
                prev = gray
            change = cv.absdiff(gray, prev).mean()
            moved, good, error = cv.calcOpticalFlowPyrLK(
                prev, gray, points, None, winSize=(15, 15), maxLevel=2
            )
            ok = (good.ravel() > 0) & (error.ravel() < 10)
            matrix = (
                cv.estimateAffinePartial2D(points[ok], moved[ok])[0]
                if ok.sum() > 6 and change < 35
                else None
            )
            motion = (
                ["", "", ""]
                if matrix is None
                else [
                    round(np.linalg.norm(matrix[:, 0]), 5),
                    round(matrix[0, 2], 4),
                    round(matrix[1, 2], 4),
                ]
            )
            w.writerow(
                [
                    count,
                    round(count / 30, 4),
                    round(change, 3),
                    round(gray.mean(), 2),
                    *np.percentile(gray, [5, 50, 95]),
                    round((gray > 230).mean(), 5),
                    *motion,
                ]
            )
            prev = gray
            if count % 15 == 0:
                index = count // 15 % 40
                if index == 0:
                    sheet.fill(0)
                for color, size in [((0, 0, 0), 3), ((0, 255, 255), 1)]:
                    cv.putText(im, str(count), (4, 19), 0, 0.55, color, size)
                x, y = index % 8 * 180, index // 8 * 320
                sheet[y : y + 320, x : x + 180] = im
                if index == 39:
                    cv.imwrite(str(a.output / f"sheet-{count // 600:03}.jpg"), sheet)
            count += 1
        if src.wait() or not count:
            raise SystemExit("Reference failed to decode")
        if (count - 1) % 600 < 585:
            cv.imwrite(str(a.output / f"sheet-{(count - 1) // 600:03}.jpg"), sheet)
    print(count, "frames at 30 fps")


if __name__ == "__main__":
    main()
