"""Render one silent 30 fps graphic for a Crimson Studio edit."""

import argparse
import math
import subprocess as sp
from functools import lru_cache
from pathlib import Path

import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ASSETS = Path(__file__).resolve().parents[1] / "assets"
cv.setNumThreads(2)
W, H = 1080, 1920


def ramp(x):
    return min(1.0, max(0.0, x))


def ease(x):
    return 1 - (1 - ramp(x)) ** 3


def blank():
    return Image.new("RGBA", (W, H))


@lru_cache(None)
def glyph(text, size, wt):
    if len(text) > 90:
        raise ValueError("Break long captions into shorter phrases.")
    font = ImageFont.truetype(
        str(ASSETS / ("Montserrat.ttf" if wt else "GreatVibes.ttf")), size * 2
    )
    if wt:
        font.set_variation_by_axes([wt])
    track = (-0.077 if wt > 600 else -0.063) * size * 2
    m = Image.new("L", (int(font.getlength(text)) + size * 3, 5 * size))
    d = ImageDraw.Draw(m)
    x = size
    if wt:
        for ch in text:
            d.text((round(x), size * 3), ch, anchor="ls", font=font, fill=255)
            x += font.getlength(ch) + track
    else:
        d.text((x, size * 3), text, font=font, anchor="ls", fill=255)
    if not m.getbbox():
        raise ValueError("Text must contain a visible glyph")
    m = m.crop(m.getbbox())
    return m.resize((m.width // 2, m.height // 2), Image.Resampling.LANCZOS)


def ink(im, m, x, y, color, alpha=1):
    left = int(x - m.width / 2)
    top = int(y - m.height / 2)
    col = Image.new("RGBA", m.size, color)
    col.putalpha(m if alpha >= 1 else m.point(lambda a: a * alpha))
    im.alpha_composite(col, (left, top))


def shade(im, m, x, y, blur=12, amt=0.7, dx=5, dy=10):
    p = blur * 3
    z = Image.new("L", (m.width + p * 2, m.height + p * 2))
    z.paste(m, (p, p))
    ink(im, z.filter(ImageFilter.GaussianBlur(blur)), x + dx, y + dy, "#0d0109", amt)


def phrase(im, t, txt, y, kind="b", bar=False, x=540, scale=1, maxw=910, black=False):
    if t < 0:
        return
    size, wt = {"b": (100, 845), "l": (59, 435), "s": (115, 0)}[kind]
    m = glyph(txt, round(size * scale), wt)
    if m.width > maxw:
        m = m.resize((maxw, round(m.height * maxw / m.width)), Image.Resampling.LANCZOS)
    a = ease((t + 0.5) / 6)
    y += int((1 - a) * 39)
    if bar:
        w = m.width + 62
        h = round(85 * scale)
        r = ease((t - 1) / 9)
        if r > 0:
            b = Image.new("L", (max(1, round(w * r)), h), 255)
            cx = x + (w - b.width) / 2
            shade(im, b, cx, y + 6, 19, 0.42 * r, 16, 22)
            ink(im, b, cx, y + 6, "#cd0013", r * (1 if black else 0.71))
    if t < 4:
        m = m.filter(ImageFilter.GaussianBlur((1 - a) * 7))
    if not black or bar:
        shade(im, m, x, y, 13, a * 0.78, 4, 10)
    ink(im, m, x, y, "#1a1417" if black and not bar else "#fffafc", a)


def stroke(im, t, x, y, w):
    a = ease(t / 10)
    for i in range(1, round(100 * a)):

        def pt(z):
            return (int(x + w * z), int(y - 38 * math.sin(z * 2.7) - 12 * z))

        ImageDraw.Draw(im).line(
            (pt((i - 1) / 100), pt(i / 100)),
            fill="#ca0020",
            width=round(10 - 9 * i / 100),
        )


Y, X = np.mgrid[0:480, 0:270].astype("f")
rng = np.random.default_rng(43)
grain = rng.normal(0, 1.4, (H, W)).astype("f")


def paper(t, grid=False):
    q = Y - X * 0.74 + 30 * np.sin(X / 130 + Y / 120) + t * 0.65
    base = (
        253
        - 14 * np.exp(-(((q + 22) / 78) ** 2))
        - 9 * np.exp(-(((q - 155) / 65) ** 2))
        - 7 * np.exp(-(((q - 393) / 38) ** 2))
    )
    mat = cv.resize(base, (W, H), interpolation=cv.INTER_CUBIC) + grain
    if grid:
        fy, fx = np.ogrid[:H, :W]
        space = 52 + round(14 * (1 - ease(t / 23)))
        a = np.exp(-(((fx - 540) / 445) ** 4) - ((fy - 960) / 395) ** 4)
        mat -= a * (
            ((fx - 540) % space < 2) * 24
            + ((fy - 960) % space < 2) * 24
            + (((fy - 960) % space < 5) & ((fx - 540) % space < 5)) * 25
        )
    return Image.fromarray(
        np.clip(np.stack([mat + 1, mat - 0.4, mat], axis=-1), 0, 255).astype("uint8")
    ).convert("RGBA")


def jewel(im, t, text, y, size, maxw):
    m = glyph(text, size, 830)
    s = min(1, maxw / m.width) * (
        1 + 0.22 * (1 - ease(t / 15)) - 0.035 * min(t, 30) / 30
    )
    w, h = int(m.width * s), int(m.height * s)
    m = m.resize((w, h), Image.Resampling.LANCZOS)
    shade(im, m, 540, y, 24, 0.45, 38, 46)
    shade(im, m, 540, y, 8, 0.55, 11, 14)
    for j in range(8, 0, -1):
        ink(im, m, 540 + j * 0.48, y + j, "#360008")
    a = np.array(m).astype("f") / 255
    dist = cv.distanceTransform((a > 0.5).astype("uint8"), cv.DIST_L2, 5)
    d = cv.GaussianBlur(np.minimum(dist, 6), (9, 9), 1.6)
    glint = (cv.Sobel(d, -1, 0, 1) + cv.Sobel(d, -1, 1, 0) * 0.45) * 11
    top = np.array([220, 5, 30])
    mid = np.array([102, 0, 8])
    C = np.linspace(top, mid, h)[:, None, :] + glint[:, :, None]
    shine = 1.3 * ramp((t - 4) / 10) - 0.13
    y1, x1 = np.ogrid[:h, :w]
    C += np.exp(-(((x1 / w - shine + 0.065 * y1 / h) / 0.065) ** 2))[:, :, None] * [
        39,
        34,
        37,
    ]
    rim = Image.fromarray(np.clip(C, 0, 255).astype("uint8")).convert("RGBA")
    rim.putalpha(m)
    im.alpha_composite(rim, (540 - w // 2, int(y - h // 2)))
    if 5 < t < 26:
        flare = Image.new("RGBA", (470, 114))
        ya, xa = np.ogrid[-57:57, -235:235]
        z = (
            np.exp(-((xa / 155) ** 2) - (ya / 6) ** 2) * 0.68
            + np.exp(-((xa / 44) ** 2) - (ya / 24) ** 2) * 0.75
            + np.exp(-((xa / 4) ** 2) - (ya / 30) ** 2) * 0.48
        )
        flare.paste((219, 241, 255, 255), (0, 0, 470, 114))
        flare.putalpha(
            Image.fromarray(
                (np.minimum(z, 1) * 235 * math.sin((t - 5) * math.pi / 21)).astype(
                    "uint8"
                )
            )
        )
        im.alpha_composite(
            flare,
            (int(540 + w * (0.05 + 0.28 * (t - 5) / 21) - 235), int(y - h // 2 - 52)),
        )


def steps(im, t):
    grp = Image.new("RGBA", (420, 440))
    a = ease((t + 1) / 9)
    for i in [2, 1, 0]:
        page = Image.new("RGBA", (420, 440))
        d = ImageDraw.Draw(page)
        d.rounded_rectangle(
            (84, 58, 336, 376),
            20,
            fill=("#fffefb", "#f0e9e9", "#e5dddd")[i],
            outline="#cfc3c2",
            width=3,
        )
        d.rounded_rectangle((150, 42, 270, 76), 12, fill="#ad0018")
        for j in range(3):
            y = 125 + j * 86
            d.rounded_rectangle((111, y, 151, y + 40), 8, fill="#efe3e1")
            d.rounded_rectangle((173, y + 6, 302, y + 14), 4, fill="#43343c")
            d.rounded_rectangle((173, y + 26, 273 - j * 16, y + 32), 3, fill="#b6a7a8")
            b = ramp((t - 3 - 4 * j) / 4)
            if b > 0:
                d.line(
                    [
                        (115, y + 19),
                        (129, y + 33),
                        (129 + round(31 * b), y + 33 - round(42 * b)),
                    ],
                    fill="#ce001b",
                    width=8,
                    joint="curve",
                )
        layer = page.rotate(6 - 10 * i * a, resample=Image.Resampling.BICUBIC)
        grp.alpha_composite(layer)
    y = int(755 + 94 * (1 - a) - 10 * math.sin(t / 8))
    shade(im, grp.getchannel("A"), 540, y, 26, 0.41, 24, 33)
    im.alpha_composite(grp, (330, y - 220))


def proof_image(path, crop):
    image = Image.open(path).convert("RGBA")
    if crop:
        x, y, w, h = crop
        if (
            min(x, y) < 0
            or min(w, h) < 1
            or x + w > image.width
            or y + h > image.height
        ):
            raise ValueError("Crop exceeds screenshot bounds")
        image = image.crop((x, y, x + w, y + h))
    mask = Image.new("L", image.size)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, image.width - 1, image.height - 1),
        radius=min(image.size) * 0.05,
        fill=255,
    )
    image.putalpha(
        Image.fromarray(np.minimum(np.asarray(mask), np.asarray(image.getchannel("A"))))
    )
    return image


def render(args, t, source):
    mode = args.mode
    if mode in ("type", "hook"):
        im = blank()
        x, y = args.x, args.y
        if mode == "hook":
            phrase(im, t, args.focus, y - 85, "b", x=x - 60)
            stroke(im, t - 4, x - 255, y + 10, 228)
            if args.lead:
                phrase(im, t - args.hit, args.lead, y + 20, "l", x=x + 40)
            if args.tail:
                phrase(im, t - args.finish, args.tail, y + 110, "s", x=x + 100)
        else:
            if args.lead:
                phrase(im, t, args.lead, y - 96, "l", x=x)
            phrase(im, t - args.hit, args.focus, y, "b", args.bar, x=x)
            if args.tail:
                phrase(
                    im,
                    t - args.finish,
                    args.tail,
                    y + 116,
                    "s",
                    x=min(x + 80, 990 - glyph(args.tail, 115, 0).width // 2)
                    if glyph(args.tail, 115, 0).width < 900
                    else x,
                )
        return im
    im = paper(t, mode != "steps")
    if mode == "steps":
        steps(im, t)
        if args.lead:
            phrase(im, t, args.lead, 1005, "l", x=476, black=True)
        phrase(im, t - args.hit, args.focus, 1110, "b", True, scale=1.24, black=True)
    elif mode == "stat":
        ink(
            im,
            Image.new("L", (int(786 * ease(t / 9)) + 1, 80), 255),
            540,
            972,
            "#d00a25",
            0.21,
        )
        if args.lead:
            phrase(im, t, args.lead, 766, "l", black=True)
        jewel(im, t, args.focus, 948, 226, 790)
        if args.tail:
            phrase(im, t - args.finish, args.tail, 1112, "l", black=True)
    else:
        z = (0.9 + 0.1 * ease((t + 1) / 12) + 0.025 * t / args.frames) * min(
            803 / source.width, 835 / source.height
        )
        p = source.resize(
            (round(source.width * z), round(source.height * z)),
            Image.Resampling.LANCZOS,
        )
        y = round(817 + 100 * (1 - ease((t + 1) / 10)))
        shade(im, p.getchannel("A"), 540, y, 36, 0.27, 22, 42)
        shade(im, p.getchannel("A"), 540, y, 6, 0.13, 5, 10)
        im.alpha_composite(p, (540 - p.width // 2, y - p.height // 2))
        if args.lead:
            phrase(im, t, args.lead, 1312, "l", x=470, scale=0.9, black=True)
        if t >= args.hit:
            jewel(im, t - args.hit, args.focus, 1445, 185, 550)
        if args.tail:
            phrase(im, t - args.finish, args.tail, 1590, "s", scale=0.9, black=True)
    return im


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["type", "hook", "stat", "proof", "steps"])
    parser.add_argument("output", type=Path)
    parser.add_argument("--focus", required=True)
    parser.add_argument("--lead")
    parser.add_argument("--tail")
    parser.add_argument("--image", type=Path)
    parser.add_argument(
        "--crop", type=int, nargs=4, metavar=("X", "Y", "WIDTH", "HEIGHT")
    )
    parser.add_argument("--frames", type=int, required=True)
    parser.add_argument("--hit", type=int, default=6)
    parser.add_argument("--finish", type=int, default=14)
    parser.add_argument("--bar", action="store_true")
    parser.add_argument("--x", type=int, default=540)
    parser.add_argument("--y", type=int, default=1180)
    parser.add_argument("--still", type=int, help="Write one local frame to a PNG")
    a = parser.parse_args()
    if a.output.exists():
        parser.error("Choose an unused output path")
    if not 0 <= a.hit < a.frames or a.tail and not 0 <= a.finish < a.frames:
        parser.error("Cue outside clip")
    if a.mode == "proof" and not a.image:
        parser.error("Use --image with proof")
    source = proof_image(a.image, a.crop) if a.mode == "proof" else None
    if a.still is not None:
        if a.output.suffix.lower() != ".png" or not 0 <= a.still < a.frames:
            parser.error("Use an in-range frame and a PNG")
        render(a, a.still, source).save(a.output)
        return
    if a.output.suffix.lower() != ".mov":
        parser.error("Use .mov for ProRes")
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-n",
        "-v",
        "error",
        "-f",
        "rawvideo",
        "-s",
        "1080x1920",
        "-pix_fmt",
        "rgba",
        "-r",
        "30",
        "-i",
        "-",
        "-an",
        "-vf",
        "scale=out_color_matrix=bt709,format=yuva444p10le",
        "-c:v",
        "prores_ks",
        "-profile:v",
        "4",
        "-alpha_bits",
        "16",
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
    with sp.Popen(cmd, stdin=sp.PIPE) as proc:
        for n in range(a.frames):
            proc.stdin.write(render(a, n, source).tobytes())
        proc.stdin.close()
        if proc.wait():
            raise SystemExit("Graphic encoding failed")


if __name__ == "__main__":
    main()
