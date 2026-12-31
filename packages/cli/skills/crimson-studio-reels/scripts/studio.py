"""Create a silent studio layer from one source range and a local RVM model."""

import argparse
import subprocess as sp
from pathlib import Path

import cv2 as c
import numpy as np
import onnxruntime as ort
from edges import comp


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("source", type=Path)
    p.add_argument("output", type=Path)
    p.add_argument("--model", type=Path, required=True)
    p.add_argument("--start", type=float, default=0)
    p.add_argument("--frames", type=int, required=True)
    p.add_argument("--speed", type=float, default=1.125)
    p.add_argument("--eyes", nargs=2, type=float, default=(0.5, 0.33))
    p.add_argument("--zoom", nargs=2, type=float, default=(1.6, 1.15))
    p.add_argument("--ease", type=int, default=21)
    p.add_argument(
        "--background",
        type=Path,
        default=Path(__file__).resolve().parents[1] / "assets" / "studio.jpg",
    )
    a = p.parse_args()
    if a.output.exists() or a.output.suffix.lower() != ".mov":
        p.error("Choose a new MOV file")
    if a.speed <= 0 or a.frames < 1 or a.start < 0 or min(a.zoom) < 1 or a.ease < 1:
        p.error("Invalid frame, speed, start or zoom")
    c.setNumThreads(2)
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 3
    session = ort.InferenceSession(
        str(a.model), opt, providers=["CPUExecutionProvider"]
    )
    state = [np.zeros((1, 1, 1, 1), np.float32)] * 4
    W, H = 1080, 1920
    plate = c.resize(c.imread(str(a.background)), (W, H), interpolation=c.INTER_AREA)
    # Preserve the practical lamp and roll the walls into deep near-black.
    plate = c.GaussianBlur(plate, (61, 61), 12)
    lut = np.clip(255 * (np.arange(256) / 255) ** 2.05 * 0.69 + 2, 0, 255).astype(
        "uint8"
    )
    plate = c.LUT(plate, lut)
    plate = c.add(c.convertScaleAbs(plate, alpha=0.83), (3, 0, 2, 0))
    y, x = np.mgrid[0:480, 0:270].astype("f")
    vig = c.resize(
        np.clip(
            0.98 - 0.28 * ((x - 135) / 150) ** 2 - 0.30 * ((y - 167) / 265) ** 2,
            0.42,
            1,
        ),
        (W, H),
    )
    vig = c.merge([vig * 0.994, vig * 0.963, vig * 0.986])
    base = ["ffmpeg", "-loglevel", "error", "-nostdin", "-n"]
    dec = base + [
        "-ss",
        str(a.start),
        "-i",
        str(a.source),
        "-vf",
        "fps=30,scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1",
        "-an",
        "-frames:v",
        str(int((a.frames - 1) * a.speed + 0.25) + 1),
        "-pix_fmt",
        "bgr24",
        "-f",
        "rawvideo",
        "-",
    ]
    enc = base + [
        "-f",
        "rawvideo",
        "-s",
        "1080x1920",
        "-pix_fmt",
        "bgr24",
        "-r",
        "30",
        "-i",
        "-",
        "-vf",
        "scale=out_color_matrix=bt709,format=yuv422p10le",
        "-c:v",
        "prores_ks",
        "-profile:v",
        "2",
        "-threads",
        "3",
        "-colorspace",
        "bt709",
        "-color_trc",
        "bt709",
        "-color_primaries",
        "bt709",
        str(a.output),
    ]
    with sp.Popen(dec, stdout=sp.PIPE) as src, sp.Popen(enc, stdin=sp.PIPE) as dest:
        current = -1
        for n in range(a.frames):
            while current < int(n * a.speed + 0.25):
                data = src.stdout.read(H * W * 3)
                if len(data) != H * W * 3:
                    raise ValueError("Range exceeds footage")
                frame = np.frombuffer(data, np.uint8).reshape(H, W, 3)
                tensor = (
                    c.resize(frame, (720, 1280), interpolation=c.INTER_AREA)[:, :, ::-1]
                    .transpose(2, 0, 1)[None]
                    .astype("f")
                    / 255
                )
                _, mask, *state = session.run(
                    None,
                    dict(
                        zip(
                            ["src", "r1i", "r2i", "r3i", "r4i", "downsample_ratio"],
                            [tensor, *state, np.array([0.375], np.float32)],
                        )
                    ),
                )
                current += 1
            alpha = c.resize((mask[0, 0] * 255 + 0.5).astype("uint8"), (W, H))
            if not alpha.any():
                raise ValueError(f"Missing subject at frame {n}")
            im = comp(plate, frame, alpha)
            im = c.multiply(im, vig, dtype=c.CV_8U)
            im = c.LUT(
                im, np.clip((np.arange(256) - 65) * 1.065 + 60, 1, 255).astype("uint8")
            )
            z = a.zoom[1] + (a.zoom[0] - a.zoom[1]) * max(0, 1 - n / a.ease) ** 2.9
            dx = np.clip(W * (0.5 - a.eyes[0] * z), W * (1 - z), 0)
            dy = np.clip(H * (0.31 - a.eyes[1] * z), H * (1 - z), 0)
            out = c.warpAffine(
                im,
                np.float32([[z, 0, dx], [0, z, dy]]),
                (W, H),
                borderMode=c.BORDER_REPLICATE,
            )
            dest.stdin.write(out.tobytes())
        dest.stdin.close()
        if dest.wait() or src.wait():
            raise SystemExit("Studio render failed")


if __name__ == "__main__":
    main()
