"""Quantize a keyed sprite to the locked 16-colour palette at a target size."""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Sequence

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import hex_to_rgb  # noqa: E402

ALPHA_THRESHOLD = 128  # alpha >= 128 is opaque; below is transparent


def _palette_array(palette: Sequence[str]) -> np.ndarray:
    return np.array([hex_to_rgb(c) if isinstance(c, str) else tuple(c[:3]) for c in palette], dtype=np.int32)


def quantize_sprite(
    img: Image.Image,
    palette: Sequence[str],
    target_w: int,
    target_h: int,
) -> Image.Image:
    """Crop to the opaque bounding box, NEAREST-resize into target_w x target_h
    and snap colours to `palette` without dithering (alpha threshold 128).

    Non-square bounding boxes are scaled uniformly to fit the target (never
    stretched) and centered on a transparent target-sized canvas.
    """
    target_w, target_h = int(target_w), int(target_h)
    rgba = np.asarray(img.convert("RGBA"))
    h, w = rgba.shape[:2]

    opaque = rgba[..., 3] >= ALPHA_THRESHOLD
    ys, xs = np.nonzero(opaque)
    if ys.size == 0:
        return Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))

    crop = rgba[ys.min() : ys.max() + 1, xs.min() : xs.max() + 1].copy()
    crop[..., 3] = np.where(crop[..., 3] >= ALPHA_THRESHOLD, 255, 0).astype(np.uint8)
    bh, bw = crop.shape[:2]

    scale = min(target_w / bw, target_h / bh)
    nw = max(1, min(target_w, int(round(bw * scale))))
    nh = max(1, min(target_h, int(round(bh * scale))))
    resized = Image.fromarray(crop, "RGBA").resize((nw, nh), Image.NEAREST)

    canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
    ox, oy = (target_w - nw) // 2, (target_h - nh) // 2
    canvas.paste(resized, (ox, oy), resized)

    arr = np.asarray(canvas).copy()
    alpha = arr[..., 3] >= ALPHA_THRESHOLD
    pal = _palette_array(palette)

    if alpha.any():
        rgb = arr[alpha, :3].astype(np.int32)
        # snap each unique colour once instead of per pixel
        uniq, inverse = np.unique(rgb, axis=0, return_inverse=True)
        d = ((uniq[:, None, :] - pal[None, :, :]) ** 2).sum(axis=2)
        snapped = pal[d.argmin(axis=1)].astype(np.uint8)
        arr[alpha, :3] = snapped[inverse.ravel()]
        arr[alpha, 3] = 255
    arr[~alpha] = 0

    return Image.fromarray(arr, "RGBA")
