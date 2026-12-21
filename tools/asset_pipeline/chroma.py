"""Magenta chroma key-out for Flow-generated art.

Pipeline: flood-fill the magenta background from the image edges, drop enclosed
magenta components of meaningful size, then un-mix the magenta fringe on the
remaining silhouette edge pixels so no purple halo survives.

Usage:
    python tools/asset_pipeline/chroma.py assets/raw/hero_idle.png assets/raw/hero_idle_keyed.png
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

KEY_RGB = (255, 0, 255)
KEY_FLOOD_DIST = 90.0    # keyed background: euclidean RGB distance < 90 from #FF00FF
FRINGE_DIST = 200.0      # fringe band: < 200 (and not keyed) gets colour un-mixed
MIN_ENCLOSED_AREA = 20   # enclosed key-coloured components at least this big are keyed


def _label_components(mask: np.ndarray) -> tuple[np.ndarray, int]:
    """4-connected component labels for a boolean mask (scanline flood fill)."""
    h, w = mask.shape
    labels = np.zeros(mask.shape, dtype=np.int32)
    comp = 0
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys.tolist(), xs.tolist()):
        if labels[y0, x0]:
            continue
        comp += 1
        labels[y0, x0] = comp
        stack = [(y0, x0)]
        while stack:
            y, x = stack.pop()
            xl = x
            while xl > 0 and mask[y, xl - 1] and not labels[y, xl - 1]:
                xl -= 1
            xr = x
            while xr < w - 1 and mask[y, xr + 1] and not labels[y, xr + 1]:
                xr += 1
            labels[y, xl : xr + 1] = comp
            for ny in (y - 1, y + 1):
                if 0 <= ny < h:
                    row = mask[ny, xl : xr + 1] & (labels[ny, xl : xr + 1] == 0)
                    if row.any():
                        for xi in (np.flatnonzero(row) + xl).tolist():
                            if not labels[ny, xi]:
                                labels[ny, xi] = comp
                                stack.append((ny, xi))
    return labels, comp


def _key_mask(rgb: np.ndarray) -> np.ndarray:
    """True where the pixel is background (edge-connected key or enclosed area >= 20)."""
    diff = rgb.astype(np.float32) - np.array(KEY_RGB, dtype=np.float32)
    dist = np.sqrt((diff * diff).sum(axis=2))
    candidate = dist < KEY_FLOOD_DIST
    if not candidate.any():
        return candidate

    labels, count = _label_components(candidate)
    if count == 0:
        return candidate

    # components touching the image border are background (flood fill from edges)
    border = np.unique(
        np.concatenate([labels[0, :], labels[-1, :], labels[:, 0], labels[:, -1]])
    )
    border = border[border > 0]

    areas = np.bincount(labels.ravel(), minlength=count + 1)
    keep = areas >= MIN_ENCLOSED_AREA
    keep[0] = False
    keep[border] = True
    return keep[labels]


def key_out(img: Image.Image) -> Image.Image:
    """Key out the #FF00FF background and un-mix the magenta fringe.

    Returns an RGBA image with alpha in {0, 255}:
    - background pixels (edge-connected key, or enclosed key components with
      area >= 20) become fully transparent;
    - fringe pixels (RGB distance < 200 from #FF00FF, not keyed) are un-mixed
      with the per-channel formula rgb = (c - (1-a)*key) / a using
      a = 1 - clamp(((r+b)/2 - g)/255, 0, 1); a < 0.1 becomes transparent;
    - all other pixels keep their colour and alpha 255.
    """
    rgb = np.asarray(img.convert("RGB"), dtype=np.float32)
    h, w, _ = rgb.shape
    out = np.zeros((h, w, 4), dtype=np.uint8)

    key = _key_mask(rgb.astype(np.uint8))
    diff = rgb - np.array(KEY_RGB, dtype=np.float32)
    dist = np.sqrt((diff * diff).sum(axis=2))
    fringe = (dist < FRINGE_DIST) & ~key

    body = ~key & ~fringe
    out[body, :3] = rgb[body].astype(np.uint8)
    out[body, 3] = 255

    if fringe.any():
        c = rgb[fringe]
        t = np.clip(((c[:, 0] + c[:, 2]) * 0.5 - c[:, 1]) / 255.0, 0.0, 1.0)
        a = 1.0 - t
        solid = a >= 0.1
        unmixed = np.zeros_like(c)
        if solid.any():
            aa = a[solid][:, None]
            keyf = np.array(KEY_RGB, dtype=np.float32)[None, :]
            unmixed[solid] = np.clip((c[solid] - (1.0 - aa) * keyf) / aa, 0.0, 255.0)
        out[fringe, :3] = np.round(unmixed).astype(np.uint8)
        out[fringe, 3] = np.where(solid, 255, 0).astype(np.uint8)

    return Image.fromarray(out, "RGBA")


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) not in (1, 2):
        print("usage: chroma.py <in.png> [out.png]", file=sys.stderr)
        return 2
    src = Path(args[0])
    dst = Path(args[1]) if len(args) == 2 else src.with_name(f"{src.stem}_keyed.png")
    keyed = key_out(Image.open(src))
    dst.parent.mkdir(parents=True, exist_ok=True)
    keyed.save(dst, format="PNG", optimize=True)
    print(f"wrote {dst}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
