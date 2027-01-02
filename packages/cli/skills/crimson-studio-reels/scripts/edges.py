from functools import lru_cache

import cv2 as cv
import numpy as np


@lru_cache(None)
def kernel(n):
    return cv.getStructuringElement(cv.MORPH_ELLIPSE, (n, n))


def ramp(x):
    return np.clip(x, 0.0, 1.0)


def grade(image):
    curve = np.arange(256, dtype=np.float32)
    base = ((curve / 255.0) ** 0.964 * 255 - 104) * 1.056 + 104
    lut = (
        np.stack([base * 0.955 + 1, base * 0.988 + 1, base * 1.016 + 2], axis=-1)
        .clip(0, 255)
        .astype("uint8")
        .reshape(256, 1, 3)
    )
    return cv.LUT(image, lut)


def comp(bg, image, mask, studio=True):
    H, W = mask.shape
    mask = cv.morphologyEx(mask, cv.MORPH_OPEN, kernel(7))
    a = cv.addWeighted(mask, 0.51, cv.erode(mask, kernel(7)), 0.49, 0)
    a = cv.LUT(a, np.clip((np.arange(256) - 16) * 255 / 230, 0, 255).astype("uint8"))
    fg = grade(image)
    # Edge colour reconstruction from pixels inside the foreground.
    rim = cv.subtract(cv.dilate(a, kernel(11)), cv.erode(a, kernel(19)))
    ys, xs = np.where((rim > 8) & (a > 0))
    weight = (cv.erode(a, kernel(13)).astype("float32") / 255.0) ** 4
    weight = cv.resize(weight, None, fx=0.5, fy=0.5, interpolation=cv.INTER_AREA)
    small = cv.resize(
        fg, (weight.shape[1], weight.shape[0]), interpolation=cv.INTER_AREA
    )
    blur = lambda x: cv.GaussianBlur(x, (17, 17), 3.8)
    w = blur(weight)
    inner = blur(small * weight[:, :, None]) / (w[:, :, None] + 1e-6)
    ix = np.minimum(xs // 2, weight.shape[1] - 1)
    iy = np.minimum(ys // 2, weight.shape[0] - 1)
    col = fg[ys, xs].astype(np.float32)
    prior = inner[iy, ix]
    valid = ramp(w[iy, ix] * 20)
    band = ramp(rim[ys, xs].astype("float32") / 204)
    v = col.mean(1)
    v0 = prior.mean(1)
    hair = ramp((810 - ys) / 86) * ramp((99 - v0) / 44)
    dark = ramp((119 - v0) / 52)
    spill = ramp((v - v0 - 4) / 40)
    amt = valid * band * np.maximum(0.35 + 0.6 * spill, hair * 0.92)
    fg[ys, xs] = np.uint8(np.clip(col + (prior - col) * amt[:, None], 0, 255))
    reduced = ramp((v - v0 - 12) / np.maximum(78, 173 - v0))
    a[ys, xs] = np.uint8(a[ys, xs] * ramp(1 - valid * band * dark * reduced * 0.85))
    a = cv.GaussianBlur(a, (9, 9), 1.42)
    if studio:
        # Soft falloff and bounce on the side facing the lamp.
        small = (
            cv.resize(a, (270, H // 4), interpolation=cv.INTER_AREA).astype("float32")
            / 255
        )
        v, u = np.ogrid[: small.shape[0], : small.shape[1]]
        right = ramp(small - cv.GaussianBlur(small, (0, 0), 10.0)) * ramp(
            (u - 106) / 54
        )
        glow = np.exp(-(((u - 221.0) / 90.0) ** 2) - ((v - 191.0) / 136.0) ** 2)
        edge = cv.resize((right * glow).astype("float32"), (W, H))
        fg = cv.add(
            fg, np.stack([edge * 6, edge * 27, edge * 60], axis=2).astype("uint8")
        )
        field = (
            0.908
            + 0.111 * np.exp(-(((u - 166.0) / 90.0) ** 2) - ((v - 171.0) / 142.0) ** 2)
        ).astype("float32")
        light = cv.resize(field, (W, H))
        fg = cv.multiply(fg, cv.merge([light] * 3), dtype=cv.CV_8U)
    al = cv.merge([a] * 3)
    return cv.add(
        cv.multiply(fg, al, scale=1 / 255), cv.multiply(bg, 255 - al, scale=1 / 255)
    )
