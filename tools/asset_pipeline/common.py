"""Shared helpers for the Hutan Lumina procedural asset pipeline.

Every pixel written to a PNG is an index into the 16-colour palette in
assets/flow/palette.json, so generated art can never drift off-palette.
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable, Mapping, Sequence

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PALETTE_JSON = ROOT / "assets" / "flow" / "palette.json"


# --------------------------------------------------------------------------- palette


def load_palette(path: str | Path | None = None) -> list[str]:
    """Load the 16 locked hex colours (lowercase) from palette.json."""
    src = Path(path) if path is not None else PALETTE_JSON
    colors = json.loads(src.read_text(encoding="utf-8"))
    if len(colors) != 16:
        raise ValueError(f"palette must have exactly 16 colours, got {len(colors)}")
    return [str(c).lower() for c in colors]


def hex_to_rgb(hex_color: str) -> tuple[int, int, int]:
    h = hex_color.lstrip("#")
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)


def rgb_to_hex(rgb: Sequence[int]) -> str:
    r, g, b = (int(max(0, min(255, round(v)))) for v in rgb[:3])
    return f"#{r:02x}{g:02x}{b:02x}"


def nearest_palette(rgb, palette: Sequence):
    """Return the entry of `palette` closest to `rgb` (squared RGB distance).

    `rgb` may be a hex string or an (r, g, b) tuple. `palette` entries may be
    hex strings or (r, g, b) tuples; the closest entry is returned unchanged
    (hex string in -> hex string out).
    """
    entries = [hex_to_rgb(c) if isinstance(c, str) else tuple(c[:3]) for c in palette]
    target = hex_to_rgb(rgb) if isinstance(rgb, str) else tuple(rgb[:3])
    best = min(
        range(len(entries)),
        key=lambda i: sum((a - b) ** 2 for a, b in zip(target, entries[i])),
    )
    return palette[best]


# --------------------------------------------------------------------------- canvas


class Canvas:
    """Index-addressed pixel buffer. Index -1 means transparent."""

    def __init__(self, w: int, h: int, fill: int = -1):
        self.w = int(w)
        self.h = int(h)
        self.p = np.full((self.h, self.w), fill, dtype=np.int16)

    # -- basic access -----------------------------------------------------
    def copy(self) -> "Canvas":
        out = Canvas(self.w, self.h)
        out.p = self.p.copy()
        return out

    def px(self, x: float, y: float, c: int) -> None:
        xi, yi = int(round(x)), int(round(y))
        if 0 <= xi < self.w and 0 <= yi < self.h:
            self.p[yi, xi] = c

    def rect(self, x: float, y: float, w: int, h: int, c: int) -> None:
        """Filled rectangle; x, y are the top-left pixel, w/h in pixels."""
        x0, y0 = int(round(x)), int(round(y))
        xs, ys = max(0, x0), max(0, y0)
        xe, ye = min(self.w, x0 + int(w)), min(self.h, y0 + int(h))
        if xe > xs and ye > ys:
            self.p[ys:ye, xs:xe] = c

    def hline(self, x0: int, x1: int, y: int, c: int) -> None:
        if x0 > x1:
            x0, x1 = x1, x0
        self.rect(x0, y, x1 - x0 + 1, 1, c)

    def vline(self, x: int, y0: int, y1: int, c: int) -> None:
        if y0 > y1:
            y0, y1 = y1, y0
        self.rect(x, y0, 1, y1 - y0 + 1, c)

    # -- shapes -----------------------------------------------------------
    def ellipse_mask(self, cx: float, cy: float, rx: float, ry: float) -> np.ndarray:
        xs = np.arange(self.w, dtype=np.float32) + 0.5
        ys = np.arange(self.h, dtype=np.float32) + 0.5
        xx, yy = np.meshgrid(xs, ys)
        return ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1.0

    def ellipse(self, cx, cy, rx, ry, c: int, where: np.ndarray | None = None) -> np.ndarray:
        mask = self.ellipse_mask(cx, cy, rx, ry)
        if where is not None:
            mask &= where
        self.p[mask] = c
        return mask

    def poly_mask(self, points: Sequence[tuple[float, float]]) -> np.ndarray:
        xs = np.arange(self.w, dtype=np.float32) + 0.5
        ys = np.arange(self.h, dtype=np.float32) + 0.5
        xx, yy = np.meshgrid(xs, ys)
        inside = np.zeros((self.h, self.w), dtype=bool)
        n = len(points)
        for i in range(n):
            x1, y1 = points[i]
            x2, y2 = points[(i + 1) % n]
            cond = ((y1 > yy) != (y2 > yy)) & (
                xx < (x2 - x1) * (yy - y1) / (y2 - y1 + 1e-12) + x1
            )
            inside ^= cond
        return inside

    def poly(self, points: Sequence[tuple[float, float]], c: int) -> np.ndarray:
        mask = self.poly_mask(points)
        self.p[mask] = c
        return mask

    def paint(self, mask: np.ndarray, c: int) -> None:
        self.p[mask] = c

    def rim(self, mask: np.ndarray, lit: int, shade: int, lit_dir=(-1, -1), offset=2.0) -> None:
        """Two-tone rim shading inside `mask`, lit from `lit_dir` (x, y sign).

        A pixel is `lit` when the pixel `offset` away toward the light is outside
        the mask (top-left edge for the default (-1, -1)); `shade` is the opposite
        edge. Works on any silhouette mask (ellipse, poly union, arbitrary).
        """
        dx, dy = lit_dir
        h, w = mask.shape
        ys, xs = np.mgrid[0:h, 0:w]

        def neighbour(ox: float, oy: float) -> tuple[np.ndarray, np.ndarray]:
            sx = xs + ox
            sy = ys + oy
            inside = (sx >= 0) & (sx < w) & (sy >= 0) & (sy < h)
            sxc = np.clip(sx, 0, w - 1).astype(int)
            syc = np.clip(sy, 0, h - 1).astype(int)
            return mask[syc, sxc], inside

        # pixel toward the light (e.g. up-left): if it is outside the mask, this
        # pixel sits on the lit edge
        toward, toward_inside = neighbour(dx * offset, dy * offset)
        lit_mask = mask & (~toward_inside | ~toward)
        # pixel away from the light: if it is outside, this pixel sits on the shade edge
        away, away_inside = neighbour(-dx * offset, -dy * offset)
        shade_mask = mask & (~away_inside | ~away)
        shade_mask &= ~lit_mask
        self.p[shade_mask] = shade
        self.p[lit_mask] = lit

    # -- whole-canvas ops -------------------------------------------------
    def outline(self, c: int = 0, diagonal: bool = True) -> None:
        filled = self.p >= 0
        dil = np.zeros_like(filled)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dx == 0 and dy == 0:
                    continue
                if not diagonal and dx != 0 and dy != 0:
                    continue
                src = filled
                ys = slice(max(0, dy), min(self.h, self.h + dy))
                xs = slice(max(0, dx), min(self.w, self.w + dx))
                yd = slice(max(0, -dy), min(self.h, self.h - dy))
                xd = slice(max(0, -dx), min(self.w, self.w - dx))
                dil[yd, xd] |= src[ys, xs]
        border = dil & ~filled
        self.p[border] = c

    def blit(self, src: "Canvas", dx: int = 0, dy: int = 0) -> None:
        x0, y0 = int(dx), int(dy)
        sx0, sy0 = max(0, -x0), max(0, -y0)
        sx1, sy1 = min(src.w, self.w - x0), min(src.h, self.h - y0)
        if sx1 <= sx0 or sy1 <= sy0:
            return
        sub = src.p[sy0:sy1, sx0:sx1]
        dst = self.p[y0 + sy0 : y0 + sy1, x0 + sx0 : x0 + sx1]
        keep = sub >= 0
        dst[keep] = sub[keep]

    def blit_wrap(self, src: "Canvas", dx: int, dy: int = 0) -> None:
        """Blit wrapping horizontally (for seamless parallax layers)."""
        self.blit(src, dx % self.w, dy)
        if dx % self.w != 0:
            self.blit(src, (dx % self.w) - self.w, dy)

    def recolor(self, mapping: Mapping[int, int]) -> "Canvas":
        out = self.copy()
        for old, new in mapping.items():
            out.p[self.p == old] = new
        return out

    def flip_x(self) -> "Canvas":
        out = Canvas(self.w, self.h)
        out.p = self.p[:, ::-1].copy()
        return out

    def to_rgba(self, palette: Sequence[str]) -> np.ndarray:
        lut = np.zeros((len(palette) + 1, 4), dtype=np.uint8)  # last entry = transparent
        for i, hex_color in enumerate(palette):
            lut[i, :3] = hex_to_rgb(hex_color)
            lut[i, 3] = 255
        idx = np.where(self.p < 0, len(palette), self.p)
        return lut[idx]


# --------------------------------------------------------------------------- io


def save_png(image, path: str | Path, palette: Sequence[str] | None = None, optimize: bool = True) -> int:
    """Save a PIL image, a Canvas, or an index array as an optimized PNG."""
    dst = Path(path)
    dst.parent.mkdir(parents=True, exist_ok=True)
    if isinstance(image, Canvas):
        pal = palette if palette is not None else load_palette()
        img = Image.fromarray(image.to_rgba(pal), "RGBA")
    elif isinstance(image, np.ndarray):
        if image.ndim == 2:
            pal = palette if palette is not None else load_palette()
            c = Canvas(image.shape[1], image.shape[0])
            c.p = image.astype(np.int16)
            img = Image.fromarray(c.to_rgba(pal), "RGBA")
        elif image.ndim == 3 and image.shape[2] == 4:
            img = Image.fromarray(image.astype(np.uint8), "RGBA")
        else:
            img = Image.fromarray(image.astype(np.uint8))
    else:
        img = image
    img.save(dst, format="PNG", optimize=optimize)
    return dst.stat().st_size


def write_json(data, path: str | Path) -> int:
    dst = Path(path)
    dst.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    dst.write_text(text, encoding="utf-8")
    return len(text.encode("utf-8"))


def grid_frames(w: int, h: int, fw: int, fh: int, names: Iterable[str]) -> dict:
    """Frame rects for `names` laid out row-major in a w x h sheet of fw x fh cells."""
    names = list(names)
    if w % fw != 0 or h % fh != 0:
        raise ValueError(f"sheet {w}x{h} is not a multiple of frame {fw}x{fh}")
    cols, rows = w // fw, h // fh
    if len(names) > cols * rows:
        raise ValueError(f"{len(names)} frames do not fit in {cols * rows} cells")
    if len(set(names)) != len(names):
        raise ValueError("frame names must be unique")
    frames = {}
    for i, name in enumerate(names):
        col, row = i % cols, i // cols
        frames[name] = {"x": col * fw, "y": row * fh, "w": fw, "h": fh}
    return frames


def rng(seed: int) -> np.random.Generator:
    """Deterministic generator: identical output on every run/version."""
    return np.random.default_rng(seed)
