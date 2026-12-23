"""Procedural, palette-locked art generator for Hutan Lumina.

Run from anywhere with:
    tools/asset_pipeline/.venv/bin/python tools/asset_pipeline/gen_programmatic.py

Every output pixel is an index into assets/flow/palette.json (16 colours).
The script is deterministic (fixed seeds): re-running it reproduces byte-identical PNGs.
It writes public/assets/** and validates dimensions, atlas coverage, palette
purity and the < 100 KB size budget at the end (exit code 1 on any failure).
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import (  # noqa: E402
    ROOT,
    Canvas,
    grid_frames,
    load_palette,
    rng,
    save_png,
    write_json,
)

# --------------------------------------------------------------------------- palette
# Index aliases for the 16 locked colours (order mirrors src/palette.ts).
INK, NIGHT, DUSK, VIOLET, FOREST, PINE, LEAF, LIME, CYAN, AQUA, MIST, PLUM, MAGENTA, PINK, GOLD, CREAM = range(16)

PALETTE = load_palette()

SPRITES_DIR = ROOT / "public" / "assets" / "sprites"
FONTS_DIR = ROOT / "public" / "assets" / "fonts"
FLOW_DIR = ROOT / "assets" / "flow"

SIZE_BUDGET = 100 * 1024


# --------------------------------------------------------------------------- small shared helpers


def _line(c: Canvas, x0: float, y0: float, x1: float, y1: float, color: int) -> None:
    """Bresenham-style pixel line (inclusive)."""
    x0, y0, x1, y1 = int(round(x0)), int(round(y0)), int(round(x1)), int(round(y1))
    dx, dy = abs(x1 - x0), -abs(y1 - y0)
    sx = 1 if x0 < x1 else -1
    sy = 1 if y0 < y1 else -1
    err = dx + dy
    while True:
        c.px(x0, y0, color)
        if x0 == x1 and y0 == y1:
            break
        e2 = 2 * err
        if e2 >= dy:
            err += dy
            x0 += sx
        if e2 <= dx:
            err += dx
            y0 += sy


def _blade(c: Canvas, x: float, base_y: int, height: int, lean: float, low: int, mid: int, tip: int) -> None:
    """Curved grass blade drawn bottom-up with a 3-tone gradient."""
    for i in range(height):
        t = i / max(1, height - 1)
        px = x + lean * t * t
        py = base_y - i
        if t < 0.3:
            color = low
        elif t < 0.78:
            color = mid
        else:
            color = tip
        c.px(px, py, color)


def _tile_we(c: Canvas, cx: float, cy: float, rx: float, ry: float, color: int) -> None:
    """Ellipse that wraps horizontally on a 16px tile (seamless tiling)."""
    for ox in (-16, 0, 16):
        c.ellipse(cx + ox, cy, rx, ry, color)


# =========================================================================== HERO
# "Penjelajah Lentera": hooded kid in a leaf cloak carrying a lantern staff.
# 32x32 frames, 8 columns. Faces right; the staff pole sits at x=21..22 and the
# lantern (5x6 box) hangs above it, centred on frame pixel (22.5, 6.0).
# src/config.ts LANTERN offsets must match that centre (sprite centre = 16,16).

LANTERN_FRAME_CENTRE = (22.5, 6.0)


def _draw_foot(c: Canvas, x0: int, y0: int, w: int = 5, h: int = 3) -> None:
    """Stubby boot: ink crease on top, dark green body with a lit corner, rounded sole."""
    for r in range(h):
        inset = 1 if r == h - 1 else 0
        color = INK if r == 0 else PINE
        c.hline(x0 + inset, x0 + w - 1 - inset, y0 + r, color)
    c.px(x0, y0 + 1, LEAF)
    c.px(x0 + 1, y0 + 1, LEAF)


def _draw_lantern(c: Canvas, x0: int, y0: int, bright: bool) -> None:
    """5x6 lantern box: gold cap/base, cyan glass, MIST core when lit bright."""
    c.px(x0 + 2, y0 - 1, GOLD)              # hanging loop
    c.hline(x0 + 1, x0 + 3, y0, GOLD)
    c.vline(x0, y0 + 1, y0 + 4, GOLD)
    c.vline(x0 + 4, y0 + 1, y0 + 4, GOLD)
    c.hline(x0 + 1, x0 + 3, y0 + 5, GOLD)
    if bright:
        c.rect(x0 + 1, y0 + 1, 3, 4, AQUA)
        c.vline(x0 + 2, y0 + 1, y0 + 4, MIST)
        c.px(x0 + 1, y0 + 4, CYAN)
        c.px(x0 + 3, y0 + 4, CYAN)
    else:
        c.rect(x0 + 1, y0 + 1, 3, 4, CYAN)
        c.vline(x0 + 2, y0 + 1, y0 + 4, AQUA)
        c.rect(x0 + 2, y0 + 2, 1, 2, MIST)


def draw_hero(pose: dict) -> Canvas:
    c = Canvas(32, 32)
    dy = int(pose.get("dy", 0))
    sway = pose.get("sway", 0.0)          # cloak hem sway (px), negative = trailing
    lean = int(pose.get("lean", 0))       # hood/face forward lean (px)
    foot_l = pose.get("foot_l", (0, 0))   # (dx, lift) for the back boot
    foot_r = pose.get("foot_r", (0, 0))   # (dx, lift) for the front boot
    arm = pose.get("arm", 0.0)            # staff hand swing (px, vertical)
    staff_raise = int(pose.get("staff_raise", 0))
    bright = bool(pose.get("bright", False))
    eyes = pose.get("eyes", "open")
    hurt = bool(pose.get("hurt", False))
    sparkles = int(pose.get("sparkles", 0))

    # ---- staff pole (behind the hand)
    staff_x = 21
    staff_top = 9 - staff_raise + dy
    staff_bot = 28 + dy
    c.vline(staff_x, staff_top, staff_bot, LEAF)
    c.vline(staff_x + 1, staff_top, staff_bot, PINE)

    # ---- lantern box, 5x6, hanging above the pole
    _draw_lantern(c, 20, staff_top - 6, bright)

    # ---- cloak body: trapezoid with a serrated leaf hem that sways/trails
    hem_y = 24.8 + dy
    body = c.poly_mask([
        (10.2, 13.4 + dy), (18.4, 13.4 + dy),
        (20.4 + sway, hem_y),
        (18.4 + sway, hem_y + 1.6), (16.4 + sway, hem_y + 0.1),
        (13.6 + sway, hem_y + 1.8), (11.4 + sway, hem_y + 0.1),
        (8.6 + sway, hem_y + 1.8), (7.6 + sway, hem_y + 0.2),
    ])
    c.paint(body, LEAF)
    c.rim(body, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=1.5)
    # leaf vein + short cloth fold
    c.vline(14, 16 + dy, 23 + dy, PINE)
    c.vline(17, 20 + dy, 23 + dy, PINE)

    # ---- hood with a pointed leaf peak at the back
    hx = 14.3 + lean
    peak = c.poly_mask([
        (11.4 + lean, 8.0 + dy), (8.8 + lean, 4.0 + dy), (13.6 + lean, 5.6 + dy),
    ])
    c.paint(peak, LEAF)
    c.rim(peak, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=1.0)
    hood = c.ellipse_mask(hx, 11.2 + dy, 4.7, 5.3)
    c.paint(hood, LEAF)
    c.rim(hood, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=1.3)

    # ---- face opening (dark void) + level glowing eyes
    face = c.ellipse_mask(hx + 0.9, 12.0 + dy, 2.8, 3.0) & hood
    c.paint(face, INK)
    if eyes == "shut":
        c.px(13 + lean, 12 + dy, MIST)
        c.px(14 + lean, 12 + dy, MIST)
        c.px(16 + lean, 12 + dy, MIST)
        c.px(17 + lean, 12 + dy, MIST)
    else:
        c.vline(13 + lean, 11 + dy, 12 + dy, CREAM)
        c.vline(16 + lean, 11 + dy, 12 + dy, CREAM)

    # ---- boots (in front of the cloak hem)
    _draw_foot(c, 10 + foot_l[0], 27 + dy - foot_l[1], 4, 3)
    _draw_foot(c, 16 + foot_r[0], 27 + dy - foot_r[1], 4, 3)

    # ---- arm + hand gripping the pole (in front of the staff)
    hand_y = 19 + dy + int(round(arm))
    _line(c, 17.4, 16.6 + dy, 20.4, hand_y, LEAF)
    _line(c, 17.8, 17.8 + dy, 20.4, hand_y + 1, PINE)
    c.rect(20, hand_y, 3, 2, CREAM)

    if hurt:
        c = c.recolor({LEAF: MAGENTA, LIME: PINK, PINE: PLUM, FOREST: PLUM})

    c.outline(INK)

    # ---- sparkles outside the silhouette (after outline so they stay 1px crisp)
    if sparkles:
        spots = [(18, 2), (27, 3), (27, 8), (18, 8), (25, 0), (29, 5), (17, 5), (26, 10)][:sparkles]
        for i, (sx, sy) in enumerate(spots):
            c.px(sx, sy + dy, AQUA if i % 2 == 0 else MIST)
    return c


def gen_hero() -> tuple[Canvas, dict]:
    frames = [
        "idle_0", "idle_1", "idle_2", "idle_3",
        "run_0", "run_1", "run_2", "run_3", "run_4", "run_5",
        "jump_0", "jump_1", "fall_0", "hurt_0", "glow_0", "glow_1",
        "die_0", "die_1",
    ]
    poses: dict[str, dict] = {}
    # idle: gentle 1px bob, cloak sway, lantern glass breathing via bright flag
    for i, (bob, sw, br) in enumerate([(0, 0.0, False), (-1, 0.4, False), (-1, 0.4, True), (0, -0.3, False)]):
        poses[f"idle_{i}"] = dict(dy=bob, sway=sw, bright=br)
    # run: 6 frames, two half-cycles. Back boot pushes off behind, front boot
    # reaches ahead with a lifted knee; the cloak trails and the hood leans in.
    run_cycle = [
        # dy, sway, foot_l(dx, lift), foot_r(dx, lift), arm
        (0, -2.0, (-2, 0), (1, 3), 0),
        (-1, -2.6, (-1, 0), (1, 1), -1),
        (0, -1.2, (0, 1), (0, 0), 0),
        (0, -2.0, (-1, 3), (1, 0), 0),
        (-1, -2.6, (-2, 1), (1, 0), -1),
        (0, -1.2, (-1, 0), (0, 1), 0),
    ]
    for i, (bob, sw, fl, fr, arm) in enumerate(run_cycle):
        poses[f"run_{i}"] = dict(
            dy=bob, sway=sw, foot_l=fl, foot_r=fr, arm=arm, lean=1, bright=(i in (1, 4)),
        )
    # jump: knees tucked, cloak swept back, lantern raised
    poses["jump_0"] = dict(dy=-1, foot_l=(0, 3), foot_r=(1, 2), sway=-1.6, arm=-1, lean=1, staff_raise=1, bright=True)
    poses["jump_1"] = dict(dy=-1, foot_l=(1, 4), foot_r=(-1, 2), sway=-2.2, arm=-2, lean=1, staff_raise=1, bright=True)
    # fall: legs reaching down, cloak streaming up/back
    poses["fall_0"] = dict(dy=0, foot_l=(-1, 1), foot_r=(1, 2), sway=-2.4, arm=-2, staff_raise=1)
    # hurt: eyes shut, body tinted magenta
    poses["hurt_0"] = dict(dy=1, sway=0.6, eyes="shut", hurt=True, arm=1)
    # glow: lantern flares, staff raised, sparkles around the glass
    poses["glow_0"] = dict(dy=0, sway=0.3, staff_raise=1, arm=-1, bright=True, sparkles=4)
    poses["glow_1"] = dict(dy=-1, sway=0.6, staff_raise=1, arm=-1, bright=True, sparkles=8)
    # die: recoil (impact flash magenta, eyes shut) lalu lunglai (warna asli, kepala menunduk)
    poses["die_0"] = dict(dy=0, sway=1.4, eyes="shut", hurt=True, arm=2, lean=-1)
    poses["die_1"] = dict(dy=2, sway=2.0, eyes="shut", arm=3, lean=0)

    cols = 8
    sheet = Canvas(cols * 32, 3 * 32)
    for i, name in enumerate(frames):
        frame = draw_hero(poses[name])
        sheet.blit(frame, (i % cols) * 32, (i // cols) * 32)
    return sheet, grid_frames(sheet.w, sheet.h, 32, 32, frames)


# =========================================================================== SLIME
# 24x24, 4 walk frames. Dark magenta gelatin with a brighter top-left rim and cream eyes.


def draw_slime(rx: float, ry: float, cy: float, cower: bool = False) -> Canvas:
    c = Canvas(24, 24)
    cx = 12.0
    body = c.ellipse_mask(cx, cy, rx, ry)
    c.paint(body, PLUM)
    c.rim(body, lit=MAGENTA, shade=NIGHT, lit_dir=(-1, -1), offset=1.7)
    # wet shine, top-left (2x1 pink + 1px glint above)
    shx = int(round(cx - rx * 0.50))
    shy = int(round(cy - ry * 0.55))
    c.hline(shx, shx + 1, shy, PINK)
    c.px(shx, shy - 1, PINK)

    ey = cy - 1.0
    if cower:
        # Mengkeret ketakutan: mata terpejam (garis CREAM di rongga gelap), mulut melengkung
        # ke bawah, dan tetes keringat CYAN di pelipis.
        eyi = int(round(ey))
        for ex in (cx - 3.5, cx + 3.5):
            exi = int(round(ex))
            socket = c.ellipse_mask(ex, ey, 1.9, 1.7) & body
            c.paint(socket, NIGHT)
            c.hline(exi - 1, exi + 1, eyi, CREAM)
        my = int(round(ey + 3.2))
        c.hline(int(cx) - 1, int(cx), my, INK)
        c.px(int(cx) - 2, my - 1, INK)
        c.px(int(cx) + 1, my - 1, INK)
        c.px(cx + rx - 2.4, cy - ry + 1.0, CYAN)
    else:
        for ex in (cx - 3.5, cx + 3.5):
            eye = c.ellipse_mask(ex, ey, 1.6, 2.05) & body
            c.paint(eye, CREAM)
            # pupil 1x2 on the inner column of each eye
            px = int(ex + 1) if ex < cx else int(ex - 1)
            c.rect(px, int(round(ey + 0.5)), 1, 2, INK)
        # tiny smile
        c.px(int(cx - 1), int(round(ey + 3.2)), INK)
        c.px(int(cx), int(round(ey + 3.2)), INK)
    c.outline(INK)
    return c


def gen_slime() -> tuple[Canvas, dict]:
    frames = ["walk_0", "walk_1", "walk_2", "walk_3", "cower_0", "cower_1"]
    shapes = [
        (8.0, 5.4, 16.8),   # squat
        (7.3, 6.4, 15.8),   # tall stretch (hop)
        (8.3, 5.0, 17.2),   # wide squash
        (7.7, 5.9, 16.4),   # mid
    ]
    cower_shapes = [(9.0, 4.0, 18.2), (8.6, 4.4, 17.8)]
    sheet = Canvas(24 * len(frames), 24)
    for i, (rx, ry, cy) in enumerate(shapes):
        sheet.blit(draw_slime(rx, ry, cy), i * 24, 0)
    for j, (rx, ry, cy) in enumerate(cower_shapes):
        sheet.blit(draw_slime(rx, ry, cy, cower=True), (4 + j) * 24, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 24, 24, frames)


# =========================================================================== MOTH
# 24x24, 4 fly frames. Cyan wings with aqua highlights, violet-dark body, cream eyes.


def draw_moth(flap: int) -> Canvas:
    cx = 12.0
    # wing tips for flap 0..3: (distance from centre, tip_y)
    tips = [(10.0, 2.6), (10.0, 4.8), (8.2, 7.4), (9.6, 5.2)]
    tip_dx, tip_y = tips[flap]

    # Build the LEFT wing pair + left antenna, then mirror column-for-column so the
    # silhouette is exactly symmetric.
    left = Canvas(24, 24)
    upper = [(cx, 8.8), (cx - tip_dx, tip_y + 0.6), (cx - tip_dx + 0.2, tip_y + 4.8), (cx, 12.6)]
    mu = left.poly_mask(upper)
    left.paint(mu, CYAN)
    left.rim(mu, lit=AQUA, shade=PINE, lit_dir=(-1, -1), offset=1.4)
    spot_cx = cx - tip_dx + 3.6
    spot_cy = tip_y + 3.4
    spot = left.ellipse_mask(spot_cx, spot_cy, 1.5, 1.3) & mu
    left.paint(spot, AQUA)
    left.px(int(spot_cx) - 1, int(spot_cy) - 1, MIST)
    _line(left, cx - 0.5, 9.8, cx - tip_dx + 1.2, tip_y + 2.2, AQUA)

    lower = [(cx, 14.2), (cx - tip_dx + 2.2, tip_y + 7.8), (cx - tip_dx + 3.2, tip_y + 11.0), (cx, 17.6)]
    ml = left.poly_mask(lower)
    left.paint(ml, CYAN)
    left.rim(ml, lit=AQUA, shade=PINE, lit_dir=(-1, -1), offset=1.2)
    _line(left, cx - 0.5, 15.2, cx - tip_dx + 4.2, tip_y + 9.4, AQUA)

    # antenna (left)
    _line(left, cx - 1.2, 7.4, cx - 3.6, 3.4, VIOLET)
    _line(left, cx - 3.6, 3.4, cx - 4.6, 2.4, VIOLET)
    left.px(cx - 4.6, 2.0, AQUA)

    c = left.copy()
    for x in range(12):
        col = left.p[:, x]
        mask = col >= 0
        if mask.any():
            c.p[mask, 23 - x] = col[mask]

    # abdomen, thorax, head (all centred on x=12 -> symmetric)
    abd = c.ellipse_mask(cx, 14.2, 1.9, 4.3)
    c.paint(abd, DUSK)
    c.rim(abd, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.1)
    th = c.ellipse_mask(cx, 10.4, 2.4, 2.3)
    c.paint(th, DUSK)
    c.rim(th, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.1)
    hd = c.ellipse_mask(cx, 7.9, 2.3, 2.0)
    c.paint(hd, DUSK)
    c.rim(hd, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.0)
    # glowing eyes on a mirror pair of columns
    c.px(10, 7, CREAM)
    c.px(13, 7, CREAM)
    c.px(10, 8, GOLD)
    c.px(13, 8, GOLD)
    c.outline(INK)
    return c


def gen_moth() -> tuple[Canvas, dict]:
    frames = ["fly_0", "fly_1", "fly_2", "fly_3"]
    sheet = Canvas(24 * 4, 24)
    for i in range(4):
        sheet.blit(draw_moth(i), i * 24, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 24, 24, frames)


# =========================================================================== SPORE
# 16x16, 4 spin frames. Golden seed with a rotating cream halo of 8 dots.


def draw_spore(frame: int) -> Canvas:
    c = Canvas(16, 16)
    cx = cy = 7.5
    base = frame * 22.5
    core = c.ellipse_mask(cx, cy, 3.3, 3.3)
    c.paint(core, GOLD)
    c.rim(core, lit=CREAM, shade=MAGENTA, lit_dir=(-1, -1), offset=1.4)
    # rotating inner glint: 4 petals, opposite rotation so the spin reads clearly
    for k in range(4):
        ang = math.radians(-base * 1.0 + k * 90.0 + 45.0)
        c.px(cx + 1.6 * math.cos(ang), cy + 1.6 * math.sin(ang), CREAM)
    c.px(cx - 0.5, cy - 0.5, CREAM)
    c.outline(INK)
    # halo: 8 cream dots at alternating radii, added AFTER the outline so they stay
    # crisp 1px motes instead of picking up an ink border
    for k in range(8):
        ang = math.radians(base + k * 45.0)
        r = 6.15 if k % 2 == 0 else 5.45
        c.px(cx + r * math.cos(ang), cy + r * math.sin(ang), CREAM)
    return c


def gen_spore() -> tuple[Canvas, dict]:
    frames = ["spin_0", "spin_1", "spin_2", "spin_3"]
    sheet = Canvas(16 * 4, 16)
    for i in range(4):
        sheet.blit(draw_spore(i), i * 16, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 16, 16, frames)


# =========================================================================== BOSS
# 48x48, 4 frames (idle_0, idle_1, hurt_0, hurt_1). Hulking forest guardian:
# violet antlers, mossy shoulders, cyan shoulder crystals, big magenta eyes, fangs.


def _apply_map(c: Canvas, mapping: dict[int, int]) -> Canvas:
    """Simultaneous palette remap (all lookups read the original buffer)."""
    out = c.copy()
    for old, new in mapping.items():
        out.p[c.p == old] = new
    return out


def draw_boss(mode: str) -> Canvas:
    c = Canvas(48, 48)
    dx, dy = 0, 0
    flash = False
    eye_mode = "open"
    mouth_open = False
    if mode == "idle_1":
        dy = -1
    elif mode == "hurt_0":
        dx, dy = 1, 1
        eye_mode = "x"
        mouth_open = True
    elif mode == "hurt_1":
        dx, dy = -1, 1
        eye_mode = "x"
        mouth_open = True
        flash = True

    cx = 24.0 + dx
    cy = 30.0 + dy

    def M(pts):
        return [(48.0 - x + dx, y + dy) for (x, y) in pts]

    def L(pts):
        return [(x + dx, y + dy) for (x, y) in pts]

    # ---- antlers (behind everything): main beam + one side tine each
    beam = [(15.0, 18.5), (12.6, 12.0), (9.8, 5.6), (9.2, 2.6), (11.8, 2.6),
            (12.4, 7.2), (14.6, 12.0), (18.2, 16.5)]
    tine = [(13.6, 11.0), (8.2, 7.4), (4.6, 8.2), (5.0, 10.6), (9.0, 10.8), (13.6, 14.6)]
    for pts in (beam, tine):
        for side_pts in (L(pts), M(pts)):
            m = c.poly_mask(side_pts)
            c.paint(m, VIOLET)
            c.rim(m, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.3)
    # bright horn tips (magenta glow)
    for (tx, ty) in [(10, 3), (11, 3), (37, 3), (38, 3), (5, 9), (6, 9), (42, 9), (43, 9)]:
        c.px(tx + dx, ty + dy, MAGENTA)

    # ---- arms (behind body)
    for side in (-1, 1):
        ax = cx + side * 15.5
        am = c.ellipse_mask(ax, 32.5 + dy, 4.2, 6.5)
        c.paint(am, DUSK)
        c.rim(am, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.6)

    # ---- shoulder crystals
    shard = [(8.6, 26.6), (5.6, 18.8), (10.8, 22.0), (12.0, 26.6)]
    for pts in (L(shard), M(shard)):
        m = c.poly_mask(pts)
        c.paint(m, CYAN)
        c.rim(m, lit=AQUA, shade=PINE, lit_dir=(-1, -1), offset=1.2)
    for (tx, ty) in [(7, 21), (40, 21)]:
        c.px(tx + dx, ty + dy, MIST)

    # ---- body
    body = c.ellipse_mask(cx, cy, 14.5, 12.5)
    c.paint(body, DUSK)
    c.rim(body, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=2.0)

    # ---- moss mantle across the crown + shoulder tufts
    for (mx, my, mrx, mry) in [(24.0, 19.4, 8.0, 3.0), (15.0, 24.0, 4.2, 2.0), (33.0, 24.0, 4.2, 2.0)]:
        mm = c.ellipse_mask(mx + dx, my + dy, mrx, mry) & body
        c.paint(mm, FOREST)
        c.rim(mm, lit=PINE, shade=FOREST, lit_dir=(-1, -1), offset=1.2)
    for (px, py) in [(13, 25), (19, 23), (29, 23), (35, 25)]:
        c.vline(px + dx, py + dy, py + dy + 1, PINE)

    # ---- eyes
    ey = cy - 2.5
    for ex in (cx - 6.5, cx + 6.5):
        socket = c.ellipse_mask(ex, ey, 4.8, 3.0) & body
        c.paint(socket, MAGENTA)
        if eye_mode == "open":
            inner = c.ellipse_mask(ex, ey, 2.9 if mode == "idle_1" else 2.6, 1.8) & body
            c.paint(inner, PINK)
            px_col = int(round(ex)) - 1 + dx
            c.rect(px_col, int(round(ey)) - 2, 2, 4, INK)
            c.px(px_col - 2, int(round(ey)) - 1, MIST)
        else:
            # squeezed shut: bold cream X over the magenta socket
            ys, xs = np.where(socket)
            x0, x1, y0, y1 = int(xs.min()), int(xs.max()), int(ys.min()), int(ys.max())
            w = x1 - x0
            for i in range(w + 1):
                yy = y0 + int(round(i * (y1 - y0) / max(1, w)))
                c.px(x0 + i, yy, CREAM)
                c.px(x1 - i, yy, CREAM)

    # ---- angry brows
    brow_l = [(11.5, 22.2), (23.0, 25.8), (23.0, 27.8), (11.5, 24.4)]
    for pts in (L(brow_l), M(brow_l)):
        c.poly(pts, NIGHT)

    # ---- mouth
    if mouth_open:
        maw = [(14.6 + dx, 34.0 + dy), (33.4 + dx, 34.0 + dy), (31.0 + dx, 42.0 + dy), (17.0 + dx, 41.0 + dy)]
        c.poly(maw, INK)
        c.rect(20 + dx, 38 + dy, 8, 2, PLUM)
        c.poly([(17.0 + dx, 34.0 + dy), (19.2 + dx, 34.0 + dy), (18.1 + dx, 38.0 + dy)], CREAM)
        c.poly([(28.8 + dx, 34.0 + dy), (31.0 + dx, 34.0 + dy), (29.9 + dx, 38.0 + dy)], CREAM)
        c.poly([(23.0 + dx, 41.0 + dy), (25.0 + dx, 41.0 + dy), (24.0 + dx, 38.0 + dy)], CREAM)
    else:
        maw = [(16.0 + dx, 34.8 + dy), (32.0 + dx, 34.8 + dy), (30.8 + dx, 40.2 + dy), (17.2 + dx, 40.2 + dy)]
        c.poly(maw, INK)
        c.rect(22 + dx, 38 + dy, 4, 1, PLUM)
        c.poly([(17.2 + dx, 34.8 + dy), (19.4 + dx, 34.8 + dy), (18.3 + dx, 38.2 + dy)], CREAM)
        c.poly([(28.6 + dx, 34.8 + dy), (30.8 + dx, 34.8 + dy), (29.7 + dx, 38.2 + dy)], CREAM)
        c.poly([(20.2 + dx, 40.2 + dy), (22.2 + dx, 40.2 + dy), (21.2 + dx, 37.2 + dy)], CREAM)
        c.poly([(25.8 + dx, 40.2 + dy), (27.8 + dx, 40.2 + dy), (26.8 + dx, 37.2 + dy)], CREAM)

    # ---- feet (in front): mossy dark-green claws with cream tips
    for fx in (19.0, 29.0):
        fm = c.ellipse_mask(fx + dx, 43.0 + dy, 4.0, 2.6)
        c.paint(fm, FOREST)
        c.rim(fm, lit=PINE, shade=FOREST, lit_dir=(-1, -1), offset=1.2)
    for (px, py) in [(16, 45), (18, 45), (30, 45), (32, 45)]:
        c.px(px + dx, py + dy, CREAM)

    if flash:
        c = _apply_map(c, {
            DUSK: VIOLET, VIOLET: MAGENTA, NIGHT: DUSK, FOREST: PLUM, PINE: MAGENTA,
            MAGENTA: PINK, CYAN: AQUA, AQUA: MIST, PLUM: MAGENTA,
        })
    c.outline(INK)
    return c


def gen_boss() -> tuple[Canvas, dict]:
    frames = ["idle_0", "idle_1", "hurt_0", "hurt_1"]
    sheet = Canvas(48 * 4, 48)
    for i, name in enumerate(frames):
        sheet.blit(draw_boss(name), i * 48, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 48, 48, frames)


# =========================================================================== PORTAL
# 32x48, 4 loop frames. Stone-violet oval frame, dark doorway, rotating cyan rings.


def draw_portal(frame: int) -> Canvas:
    c = Canvas(32, 48)
    cx, cy = 16.0, 24.0
    outer = c.ellipse_mask(cx, cy, 13.0, 21.0)
    inner = c.ellipse_mask(cx, cy, 9.0, 17.0)
    ring = outer & ~inner
    c.paint(ring, DUSK)
    c.rim(ring, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=2.0)
    c.paint(inner, INK)

    xs = np.arange(32, dtype=np.float32)[None, :] + 0.5
    ys = np.arange(48, dtype=np.float32)[:, None] + 0.5
    u = (xs - cx) / 9.0
    v = (ys - cy) / 17.0
    rr = np.sqrt(u * u + v * v)
    af = ((np.arctan2(v, u) / (2 * math.pi)) % 1.0)

    rings = [(0.36, 0.055, 3, AQUA), (0.62, 0.05, 5, CYAN), (0.86, 0.055, 7, AQUA)]
    for r0, width, n, col in rings:
        dash = ((af * n) + frame * 0.25) % 1.0
        band = (np.abs(rr - r0) < width) & (dash < 0.52) & inner
        c.p[band] = col

    # swirl in the throat of the portal
    swirl = inner & (rr < 0.30) & (((rr * 4.0 - af * 2.0 - frame * 0.25) % 1.0) < 0.5)
    c.p[swirl] = AQUA
    c.paint(c.ellipse_mask(cx, cy, 1.8, 2.8) & inner, MIST)

    # rune stones on the frame, rotating 90 deg per frame
    for k in range(4):
        ang = math.radians(45 + frame * 90 + k * 90)
        x = cx + 11.0 * math.cos(ang)
        y = cy + 19.0 * math.sin(ang)
        c.rect(int(round(x)) - 1, int(round(y)) - 1, 2, 2, AQUA)
        c.px(int(round(x)) - 1, int(round(y)) - 1, MIST)

    c.outline(INK)
    return c


def gen_portal() -> tuple[Canvas, dict]:
    frames = ["loop_0", "loop_1", "loop_2", "loop_3"]
    sheet = Canvas(32 * 4, 48)
    for i in range(4):
        sheet.blit(draw_portal(i), i * 32, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 32, 48, frames)


# =========================================================================== CHECKPOINT
# 16x32, two states: off (unlit plum lamp with dying ember) / on (gold-cream lantern + rays).


def draw_checkpoint(on: bool) -> Canvas:
    c = Canvas(16, 32)
    cx = 8.0
    # side leaves behind stem
    lm = c.ellipse_mask(5.0, 22.5, 2.4, 1.1)
    c.paint(lm, LEAF)
    c.rim(lm, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=0.9)
    rm = c.ellipse_mask(11.0, 21.2, 2.2, 1.0)
    c.paint(rm, LEAF)
    c.rim(rm, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=0.9)
    # stem
    c.rect(7, 17, 2, 11, PINE)
    c.vline(7, 17, 27, LEAF)
    # root/pedestal
    ped = c.ellipse_mask(8.0, 29.4, 4.8, 2.3)
    c.paint(ped, DUSK)
    c.rim(ped, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.3)
    c.px(4, 29, PINE)
    c.px(11, 29, PINE)
    # bulb
    bulb = c.ellipse_mask(cx, 12.8, 4.2, 5.0)
    if on:
        c.paint(bulb, GOLD)
        c.rim(bulb, lit=CREAM, shade=MAGENTA, lit_dir=(-1, -1), offset=1.5)
        c.paint(c.ellipse_mask(cx, 13.2, 2.6, 3.3) & bulb, CREAM)
        c.paint(c.ellipse_mask(cx, 13.2, 1.2, 1.7) & bulb, MIST)
    else:
        c.paint(bulb, PLUM)
        c.rim(bulb, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.5)
        c.paint(c.ellipse_mask(cx, 13.2, 1.8, 2.4) & bulb, VIOLET)
        c.px(7, 13, GOLD)
        c.px(8, 13, GOLD)
    # leaf hood over the bulb top
    hood = c.ellipse_mask(cx, 7.4, 4.9, 2.6)
    c.paint(hood, DUSK)
    c.rim(hood, lit=VIOLET, shade=NIGHT, lit_dir=(-1, -1), offset=1.3)
    top_leaf = [(8.0, 6.6), (6.2, 3.4), (7.4, 2.2), (9.6, 3.0), (10.2, 5.2), (8.8, 6.8)]
    m = c.poly_mask(top_leaf)
    c.paint(m, LEAF)
    c.rim(m, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=1.0)
    c.px(6, 4, LEAF)
    # tiny hanging leaf tips from the hood
    c.px(4, 8, LEAF)
    c.px(11, 8, LEAF)
    c.px(3, 9, PINE)
    c.px(12, 9, PINE)

    c.outline(INK)

    if on:
        # glow rays outside the silhouette (after outline so they stay 1px crisp)
        for (px, py) in [(2, 8), (13, 8), (1, 12), (14, 12), (3, 4), (12, 4), (8, 1), (4, 19), (11, 19)]:
            c.px(px, py, CREAM)
        for (px, py) in [(2, 11), (13, 11)]:
            c.px(px, py, GOLD)
    return c


def gen_checkpoint() -> tuple[Canvas, dict]:
    frames = ["off", "on"]
    sheet = Canvas(16 * 2, 32)
    for i, on in enumerate((False, True)):
        sheet.blit(draw_checkpoint(on), i * 16, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 16, 32, frames)


# =========================================================================== HEART (UI)
# 16x16, 2 frames (full, empty). Ikon nyawa HUD — hati piksel, bukan sprite hero.

HEART_ROWS = [
    "..XXX....XXX..",
    ".XXXXX..XXXXX.",
    ".XXXXXXXXXXXX.",
    "XXXXXXXXXXXXXX",
    "XXXXXXXXXXXXXX",
    ".XXXXXXXXXXXX.",
    "..XXXXXXXXXX..",
    "...XXXXXXXX...",
    "....XXXXXX....",
    ".....XXXX.....",
    "......XX......",
]


def draw_heart(full: bool) -> Canvas:
    c = Canvas(16, 16)
    mask = np.zeros((16, 16), dtype=bool)
    for row_i, row in enumerate(HEART_ROWS):
        for col_i, ch in enumerate(row):
            if ch == "X":
                mask[row_i + 2, col_i + 1] = True
    if full:
        c.paint(mask, MAGENTA)
        c.rim(mask, lit=PINK, shade=PLUM, lit_dir=(-1, -1), offset=1.8)
        c.px(4, 4, CREAM)
        c.px(5, 4, MIST)
        c.px(11, 5, PINK)
    else:
        c.paint(mask, NIGHT)
        c.rim(mask, lit=DUSK, shade=INK, lit_dir=(-1, -1), offset=1.8)
    c.outline(INK if full else VIOLET)
    return c


def gen_heart() -> tuple[Canvas, dict]:
    frames = ["full", "empty"]
    sheet = Canvas(16 * 2, 16)
    for i, full in enumerate((True, False)):
        sheet.blit(draw_heart(full), i * 16, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 16, 16, frames)


# =========================================================================== ANAK DESA
# 24x32, 2 frames (idle_0 tangan turun, idle_1 melambai). Anak desa yang
# diselamatkan dari akar Jantung Hutan: rambut plum, wajah cream, tunik krem
# bersabuk emas, sandal hijau tua. Dipakai di layar penutup level 3.

def draw_child(wave: bool) -> Canvas:
    c = Canvas(24, 32)

    # ---- kaki: celana daun sampai mata kaki, sandal emas (baris paling bawah = 30)
    # pinggang celana tepat di bawah tunik
    c.rect(8, 25, 8, 2, LEAF)
    c.vline(8, 25, 26, LIME)
    c.vline(15, 25, 26, PINE)
    c.px(12, 26, PINE)
    # dua pipa celana dengan celah di tengah
    c.rect(8, 27, 3, 2, LEAF)
    c.rect(13, 27, 3, 2, LEAF)
    c.vline(8, 27, 28, LIME)
    c.vline(10, 27, 28, PINE)
    c.vline(13, 27, 28, LIME)
    c.vline(15, 27, 28, PINE)
    # sandal emas: tali di baris 29, sol plum menjorok ke depan di baris 30
    c.rect(7, 29, 4, 1, GOLD)
    c.px(7, 29, CREAM)
    c.px(8, 29, CREAM)
    c.hline(6, 10, 30, PLUM)
    c.rect(12, 29, 4, 1, GOLD)
    c.px(12, 29, CREAM)
    c.px(13, 29, CREAM)
    c.hline(12, 16, 30, PLUM)

    # ---- tunik: trapesium dengan tepi bergerigi halus
    body = c.poly_mask([
        (8.4, 16.6), (15.6, 16.6),
        (17.2, 23.6), (15.6, 24.0), (13.4, 23.4),
        (12.0, 24.2), (10.6, 23.4), (8.4, 24.0), (6.8, 23.6),
    ])
    c.paint(body, CREAM)
    c.rim(body, lit=MIST, shade=GOLD, lit_dir=(-1, -1), offset=1.4)
    # sabuk emas + simpul, duduk di pinggang tepat di atas hem
    c.hline(8, 16, 21, GOLD)
    c.hline(9, 15, 22, GOLD)
    c.px(12, 21, PINK)
    c.px(12, 22, PINK)

    # ---- lengan
    if wave:
        # lengan kanan terangkat melambai: tiga balok bertingkat + tangan
        c.rect(17, 16, 2, 3, CREAM)
        c.rect(18, 13, 2, 3, CREAM)
        c.vline(19, 16, 18, GOLD)
        c.vline(19, 13, 14, GOLD)
        c.rect(18, 10, 3, 3, CREAM)
        c.px(19, 10, MIST)
        c.px(20, 12, GOLD)
    else:
        _line(c, 8.2, 18.4, 6.4, 24.0, CREAM)
        _line(c, 7.6, 18.4, 5.8, 24.0, GOLD)
        c.rect(5, 24, 3, 3, CREAM)
        c.px(5, 26, GOLD)
    _line(c, 16.0, 18.4, 17.6, 24.2, CREAM)
    _line(c, 15.6, 18.6, 17.2, 24.4, GOLD)
    c.rect(17, 24, 3, 3, CREAM)
    c.px(19, 26, GOLD)

    # ---- kepala: rambut plum, wajah cream, poni bergerigi
    hair = c.ellipse_mask(12.0, 8.8, 6.8, 5.8)
    c.paint(hair, PLUM)
    c.rim(hair, lit=MAGENTA, shade=INK, lit_dir=(-1, -1), offset=1.2)
    face = c.ellipse_mask(12.0, 12.0, 5.0, 5.0)
    c.paint(face, CREAM)
    c.rim(face, lit=CREAM, shade=GOLD, lit_dir=(-1, -1), offset=1.2)
    bangs = c.poly_mask([
        (7.2, 7.6), (16.8, 7.6), (16.8, 10.0), (15.0, 8.8),
        (13.2, 10.2), (11.4, 8.8), (9.6, 10.2), (7.2, 8.8),
    ])
    c.paint(bangs, PLUM)
    c.paint(bangs & c.poly_mask([(7.2, 7.6), (10.0, 7.6), (9.6, 10.2), (7.2, 8.8)]), MAGENTA)

    # mata, pipi, mulut
    c.vline(9, 12, 13, INK)
    c.vline(14, 12, 13, INK)
    c.px(9, 12, MIST)
    c.px(14, 12, MIST)
    c.px(7, 14, PINK)
    c.px(16, 14, PINK)
    c.px(12, 15, GOLD)
    c.px(11, 15, GOLD)
    c.px(13, 15, GOLD)

    c.outline(INK)
    return c


def gen_child() -> tuple[Canvas, dict]:
    frames = ["idle_0", "idle_1"]
    sheet = Canvas(32 * 2, 32)
    for i, wave in enumerate((False, True)):
        # sel 32x32, anak 24 px digambar di tengah (offset 4) agar origin 0.5 pas
        sheet.blit(draw_child(wave), i * 32 + 4, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 32, 32, frames)


# =========================================================================== SPORE PLANT
# 24x24, 4 frames (idle_0, idle_1, shoot_0, shoot_1). Rooted ambush plant: leaf
# collar on the ground, thick stem, magenta pod head with cyan throat that opens to
# fire a lobbed spore. Head sways when idle; bottom row sits on the ground line.

PLANT_MUZZLE = (0.0, -8.0)  # offset of the mouth from sprite centre (12, 12)


def draw_plant(mouth: int, sway: float, tilt: float) -> Canvas:
    c = Canvas(24, 24)
    # leaf collar anchored on the ground line (y=23)
    for (lx, ly, rx, ry, col, lit, shade) in [
        (4.6, 21.2, 4.6, 1.9, LEAF, LIME, PINE),
        (19.4, 21.4, 4.4, 1.8, LEAF, LIME, PINE),
        (8.2, 22.4, 3.0, 1.4, PINE, LEAF, FOREST),
        (16.4, 22.5, 2.8, 1.3, PINE, LEAF, FOREST),
    ]:
        m = c.ellipse_mask(lx, ly, rx, ry)
        c.paint(m, col)
        c.rim(m, lit=lit, shade=shade, lit_dir=(-1, -1), offset=1.0)
    # stem
    c.rect(11, 14, 2, 8, PINE)
    c.vline(11, 14, 21, LEAF)
    # pod head
    hx = 12.0 + sway
    hy = 10.4 + tilt
    head = c.ellipse_mask(hx, hy, 6.4, 5.2)
    c.paint(head, MAGENTA)
    c.rim(head, lit=PINK, shade=PLUM, lit_dir=(-1, -1), offset=1.6)
    # cyan speckles on the crown
    for (sx, sy) in [(-2.8, -3.4), (1.6, -3.9), (4.0, -1.6), (-4.8, -1.0)]:
        c.px(hx + sx, hy + sy, CYAN)
    # narrow glowing eyes
    eyi = int(round(hy - 1.2))
    c.hline(int(round(hx - 4.2)), int(round(hx - 2.2)), eyi, CREAM)
    c.hline(int(round(hx + 2.2)), int(round(hx + 4.2)), eyi, CREAM)
    c.px(hx - 3.2, eyi + 1, GOLD)
    c.px(hx + 3.2, eyi + 1, GOLD)
    # mouth: closed slit -> open cavity with cyan throat glow
    my = hy + 2.4
    if mouth == 0:
        c.hline(int(round(hx - 2.4)), int(round(hx + 1.4)), int(round(my)), INK)
        c.px(hx - 2.0, my + 1, CREAM)
        c.px(hx + 1.0, my + 1, CREAM)
    else:
        rx = 3.2 if mouth == 1 else 4.2
        ry = 1.5 if mouth == 1 else 2.2
        cavity = c.ellipse_mask(hx, my + 0.4, rx, ry) & head
        c.paint(cavity, NIGHT)
        glow = c.ellipse_mask(hx, my + 0.6, rx * 0.55, ry * 0.55) & cavity
        c.paint(glow, AQUA if mouth == 1 else CYAN)
        c.paint(c.ellipse_mask(hx, my + 0.6, rx * 0.25, ry * 0.28) & cavity, MIST if mouth == 2 else AQUA)
        # cream fangs on the upper lip
        c.px(hx - rx + 0.6, my - ry + 0.8, CREAM)
        c.px(hx + rx - 0.8, my - ry + 0.8, CREAM)
    c.outline(INK)
    return c


def gen_plant() -> tuple[Canvas, dict]:
    frames = ["idle_0", "idle_1", "shoot_0", "shoot_1"]
    poses = [(0, 0.0, 0.0), (0, 0.9, 0.0), (1, 0.0, -1.0), (2, 0.0, -1.0)]
    sheet = Canvas(24 * len(frames), 24)
    for i, (mouth, sway, tilt) in enumerate(poses):
        sheet.blit(draw_plant(mouth, sway, tilt), i * 24, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 24, 24, frames)


# =========================================================================== LUCKY BOX
# 16x16, 3 frames (idle_0, idle_1, used). Bumpable gold box with a cyan gem and a
# twinkling corner sparkle; after it has been bumped the gem goes dark (used).


def draw_luckybox(used: bool, twinkle: int) -> Canvas:
    c = Canvas(16, 16)
    if used:
        frame, panel, bevel, shade, rivet = DUSK, NIGHT, VIOLET, INK, PLUM
    else:
        frame, panel, bevel, shade, rivet = GOLD, PLUM, CREAM, MAGENTA, CREAM
    c.rect(1, 2, 14, 12, frame)
    c.rect(3, 4, 10, 8, panel)
    # bevel: lit top/left, shaded bottom/right
    c.hline(2, 12, 2, bevel)
    c.vline(1, 3, 13, bevel)
    c.hline(3, 13, 13, shade)
    c.vline(14, 3, 13, shade)
    # rivets on the four corners
    for (rx, ry) in [(2, 3), (13, 3), (2, 13), (13, 13)]:
        c.px(rx, ry, rivet)
    # centre gem
    gem = c.poly_mask([(8, 5.0), (10.5, 8.0), (8, 11.0), (5.5, 8.0)])
    if used:
        c.paint(gem, DUSK)
        c.px(7, 8, INK)
        c.px(8, 8, INK)
    else:
        c.paint(gem, CYAN)
        c.rim(gem, lit=MIST, shade=AQUA, lit_dir=(-1, -1), offset=1.4)
        c.px(7, 7, CREAM)
    c.outline(INK)
    if not used:
        # twinkling sparkle pair (drawn after the outline so it stays 1px crisp)
        if twinkle == 0:
            c.px(13, 1, CREAM)
            c.px(2, 0, CREAM)
        else:
            c.px(12, 1, MIST)
            c.px(1, 1, MIST)
            c.px(14, 0, CREAM)
    return c


def gen_luckybox() -> tuple[Canvas, dict]:
    frames = ["idle_0", "idle_1", "used"]
    sheet = Canvas(16 * len(frames), 16)
    sheet.blit(draw_luckybox(False, 0), 0, 0)
    sheet.blit(draw_luckybox(False, 1), 16, 0)
    sheet.blit(draw_luckybox(True, 0), 32, 0)
    return sheet, grid_frames(sheet.w, sheet.h, 16, 16, frames)


# =========================================================================== TILES
# 16x16, 8 columns. Ground/brick patterns wrap horizontally so rows tile seamlessly.


def tile_ground_top() -> Canvas:
    c = Canvas(16, 16)
    c.rect(0, 4, 16, 12, NIGHT)
    for cx, cy, rx, ry in [(4.0, 9.0, 2.8, 1.8), (11.5, 7.6, 2.4, 1.6), (8.0, 13.0, 3.0, 1.8),
                           (14.0, 13.5, 2.0, 1.5), (1.5, 13.8, 2.2, 1.4)]:
        _tile_we(c, cx, cy, rx, ry, DUSK)
    for x, y in [(6, 6), (12, 11), (2, 10), (9, 14)]:
        c.px(x, y, VIOLET)
        c.px(x + 1, y, VIOLET)
    c.hline(0, 15, 4, NIGHT)
    # roots reaching down from the grass line
    for x, y in [(5, 5), (5, 6), (5, 7), (11, 5), (12, 5), (12, 6), (12, 7), (12, 8)]:
        c.px(x, y, FOREST if y > 5 else PINE)
    # grass: bright top, ragged bioluminescent drips into the soil
    c.hline(0, 15, 0, LIME)
    for x in (5, 13):
        c.px(x, 0, LEAF)
    r = rng(101)
    for x in range(16):
        c.px(x, 1, LEAF if r.random() < 0.42 else LIME)
        c.px(x, 2, PINE if r.random() < 0.30 else LEAF)
        roll = r.random()
        c.px(x, 3, LEAF if roll < 0.22 else (NIGHT if roll < 0.40 else PINE))
    for x in range(16):
        if r.random() < 0.28:
            c.px(x, 4, PINE)
    return c


def tile_ground_mid() -> Canvas:
    c = Canvas(16, 16)
    c.rect(0, 0, 16, 16, NIGHT)
    for cx, cy, rx, ry in [(4.0, 3.2, 2.8, 1.8), (11.5, 5.2, 2.4, 1.6), (6.0, 9.2, 2.6, 1.8),
                           (13.2, 12.0, 2.0, 1.4), (2.0, 13.0, 2.3, 1.5), (9.0, 14.2, 2.6, 1.5)]:
        _tile_we(c, cx, cy, rx, ry, DUSK)
    for x, y in [(3, 6), (10, 2), (14, 8), (7, 12)]:
        c.px(x, y, VIOLET)
        c.px(x + 1, y, VIOLET)
    for x, y, col in [(12, 0, FOREST), (12, 1, FOREST), (12, 2, PINE), (13, 3, FOREST),
                      (13, 4, FOREST), (2, 8, FOREST), (3, 9, PINE), (8, 5, FOREST)]:
        c.px(x, y, col)
    return c


def tile_brick() -> Canvas:
    c = Canvas(16, 16)
    c.rect(0, 0, 16, 16, INK)  # mortar
    for row in range(4):
        y = row * 4 + 1
        spans = [(0, 6), (8, 14)] if row % 2 == 0 else [(0, 2), (4, 10), (12, 15)]
        for x0, x1 in spans:
            c.rect(x0, y, x1 - x0 + 1, 3, VIOLET)
            c.hline(x0, x1, y + 2, DUSK)
    # moss creeping through the mortar
    for x, y, col in [(7, 3, LEAF), (8, 4, PINE), (11, 11, PINE), (3, 7, LEAF), (15, 7, PINE),
                      (5, 15, PINE), (13, 15, LEAF), (6, 9, LEAF), (7, 9, PINE), (0, 11, PINE)]:
        c.px(x, y, col)
    c.px(4, 2, DUSK)
    c.px(10, 6, DUSK)
    return c


def tile_oneway() -> Canvas:
    c = Canvas(16, 16)
    c.hline(0, 15, 0, LIME)
    c.hline(0, 15, 1, LEAF)
    for x in (2, 6, 10, 14):
        c.px(x, 1, LIME)
    c.hline(0, 15, 2, LEAF)
    c.hline(0, 15, 3, PINE)
    # serrated leaf underside + hanging vines
    for x in (0, 1, 5, 6, 9, 10, 14, 15):
        c.px(x, 4, PINE)
    for x in (5, 10):
        c.px(x, 5, PINE)
    c.px(10, 6, PINE)
    c.px(4, 4, INK)
    c.px(8, 4, INK)
    c.px(13, 4, INK)
    c.vline(2, 4, 7, PINE)
    c.px(2, 8, FOREST)
    c.vline(13, 5, 6, PINE)
    c.px(7, 1, PINE)
    c.px(11, 2, PINE)
    return c


def tile_reveal_solid() -> Canvas:
    c = Canvas(16, 16)
    c.rect(1, 0, 14, 16, INK)
    c.rect(0, 1, 16, 14, INK)
    c.rect(2, 1, 12, 14, AQUA)
    c.rect(1, 2, 14, 12, AQUA)
    c.rect(3, 2, 10, 12, CYAN)
    c.rect(2, 3, 12, 10, CYAN)
    for y in range(3, 13):
        for x in range(3, 13):
            if (x + y) % 5 == 0 and c.p[y, x] == CYAN:
                c.p[y, x] = AQUA
    c.rect(7, 7, 2, 2, MIST)
    c.px(6, 7, MIST)
    c.px(9, 8, MIST)
    return c


def tile_reveal_silhouette() -> Canvas:
    c = Canvas(16, 16)
    for x in range(16):
        if x % 4 in (1, 2):
            c.px(x, 1, DUSK)
            c.px(x, 14, DUSK)
    for y in range(16):
        if y % 4 in (1, 2):
            c.px(1, y, DUSK)
            c.px(14, y, DUSK)
    for x, y in [(2, 2), (13, 2), (2, 13), (13, 13)]:
        c.px(x, y, VIOLET)
    for x, y in [(6, 5), (9, 5), (6, 10), (9, 10)]:
        c.px(x, y, DUSK)
    c.px(7, 7, AQUA)
    c.px(8, 8, VIOLET)
    return c


def tile_thorn() -> Canvas:
    c = Canvas(16, 16)
    c.rect(0, 13, 16, 3, NIGHT)
    for x in range(16):
        if x % 3 in (0, 1):
            c.px(x, 12, DUSK)
    for x, y, col in [(4, 14, DUSK), (5, 14, DUSK), (11, 14, DUSK), (13, 13, VIOLET),
                      (14, 13, VIOLET), (2, 13, VIOLET), (8, 15, DUSK)]:
        c.px(x, y, col)
    spikes = [
        [(1.0, 13.6), (2.5, 6.5), (4.0, 13.6)],
        [(5.0, 13.6), (6.9, 1.5), (8.6, 13.6)],
        [(9.4, 13.6), (10.9, 4.5), (12.4, 13.6)],
        [(12.6, 13.6), (14.3, 7.5), (15.6, 13.6)],
    ]
    for pts in spikes:
        m = c.poly_mask(pts)
        c.paint(m, MAGENTA)
        c.rim(m, lit=PINK, shade=PLUM, lit_dir=(-1, -1), offset=1.1)
    return c


def tile_deco_1() -> Canvas:
    c = Canvas(16, 16)
    blades = [
        (7.0, 15, 11, -1.2, PINE, LEAF, LIME),
        (8.0, 15, 13, 1.0, PINE, LEAF, LIME),
        (5.0, 15, 8, -1.6, PINE, LEAF, LIME),
        (10.6, 15, 9, 1.8, PINE, LEAF, LIME),
        (3.8, 15, 5, -1.2, PINE, LEAF, LEAF),
        (12.0, 15, 6, 1.4, PINE, LEAF, LEAF),
        (9.2, 15, 6, 0.6, PINE, LEAF, LIME),
        (6.4, 15, 7, -0.6, PINE, LEAF, LEAF),
    ]
    for x, by, h, lean, low, mid, tip in blades:
        _blade(c, x, by, h, lean, low, mid, tip)
    for x in (5, 6, 7, 8, 9, 10):
        c.px(x, 15, PINE)
    return c


def tile_deco_2() -> Canvas:
    c = Canvas(16, 16)
    cap = c.ellipse_mask(8.0, 6.4, 5.2, 3.4)
    c.paint(cap, CYAN)
    c.rim(cap, lit=AQUA, shade=PINE, lit_dir=(-1, -1), offset=1.6)
    for x, y in [(6, 5), (7, 5), (10, 6), (10, 7), (8, 4)]:
        c.px(x, y, MIST)
    # gills under the cap
    c.hline(4, 11, 9, INK)
    # stem
    c.rect(7, 9, 2, 6, MIST)
    c.vline(8, 9, 14, PINE)
    # mossy base
    for x in (5, 6):
        c.px(x, 14, LEAF)
    for x, y, col in [(9, 14, LEAF), (10, 14, PINE), (4, 15, PINE), (11, 15, PINE), (8, 15, PINE)]:
        c.px(x, y, col)
    c.outline(INK)
    return c


def tile_deco_3() -> Canvas:
    c = Canvas(16, 16)
    c.rect(7, 9, 2, 7, PINE)
    c.vline(7, 10, 15, LEAF)
    lm = c.ellipse_mask(4.8, 12.2, 2.3, 1.0)
    c.paint(lm, LEAF)
    c.rim(lm, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=0.8)
    rm = c.ellipse_mask(11.2, 11.0, 2.1, 0.9)
    c.paint(rm, LEAF)
    c.rim(rm, lit=LIME, shade=PINE, lit_dir=(-1, -1), offset=0.8)
    bud = c.ellipse_mask(8.0, 5.2, 2.7, 3.2)
    c.paint(bud, GOLD)
    c.rim(bud, lit=CREAM, shade=MAGENTA, lit_dir=(-1, -1), offset=1.2)
    c.rect(7, 8, 2, 1, PINE)
    c.px(6, 8, PINE)
    c.px(9, 8, PINE)
    c.outline(INK)
    return c


TILE_BUILDERS = [
    ("ground_top", tile_ground_top),
    ("ground_mid", tile_ground_mid),
    ("brick", tile_brick),
    ("oneway", tile_oneway),
    ("reveal_solid", tile_reveal_solid),
    ("reveal_silhouette", tile_reveal_silhouette),
    ("thorn", tile_thorn),
    ("deco_1", tile_deco_1),
    ("deco_2", tile_deco_2),
    ("deco_3", tile_deco_3),
]


def gen_tiles() -> tuple[Canvas, dict]:
    cols = 8
    names = [n for n, _ in TILE_BUILDERS]
    rows = (len(names) + cols - 1) // cols
    sheet = Canvas(cols * 16, rows * 16)
    for i, (_, fn) in enumerate(TILE_BUILDERS):
        sheet.blit(fn(), (i % cols) * 16, (i // cols) * 16)
    return sheet, grid_frames(sheet.w, sheet.h, 16, 16, names)



# =========================================================================== CAVE BACKWALL
# 32x32 dark rock backdrop drawn behind cave interiors (TileSprite, wraps both axes).


def _wrap_blob(c: Canvas, cx: float, cy: float, rx: float, ry: float, color: int, size: int = 32) -> None:
    for ox in (-size, 0, size):
        for oy in (-size, 0, size):
            c.paint(c.ellipse_mask(cx + ox, cy + oy, rx, ry), color)


def gen_cave_wall() -> Canvas:
    """Dark strata wall for cave interiors; periodic in x and y so a TileSprite tiles clean."""
    c = Canvas(32, 32)
    c.rect(0, 0, 32, 32, NIGHT)
    r = rng(4242)
    xs = np.arange(32, dtype=np.float32)[None, :]
    ys = np.arange(32, dtype=np.float32)[:, None]
    th = 2 * np.pi / 32.0
    band = np.sin(th * (ys * 2.0 + 9.0 * np.sin(th * xs)))
    c.p[band > 0.35] = DUSK
    for _ in range(9):
        _wrap_blob(c, float(r.uniform(0, 32)), float(r.uniform(0, 32)),
                   float(r.uniform(2.0, 4.2)), float(r.uniform(1.6, 3.2)), DUSK)
    for _ in range(5):
        _wrap_blob(c, float(r.uniform(0, 32)), float(r.uniform(0, 32)),
                   float(r.uniform(1.2, 2.4)), float(r.uniform(1.0, 2.0)), VIOLET)
    for (mx, my) in [(5.5, 7.0), (21.0, 12.5), (12.0, 25.0), (28.5, 27.5)]:
        _wrap_blob(c, mx, my, 2.6, 1.2, PINE)
    for (gx, gy) in [(9, 17), (24, 4), (18, 29)]:
        c.px(gx, gy, CYAN)
        c.px(gx, gy + 1, PINE)
    return c

# =========================================================================== BACKGROUNDS
# 960x270 parallax layers. Far = night sky + purple ridges, mid = dark forest
# silhouettes, near = foreground bushes. Mid/near are transparent above the foliage.

W_BG, H_BG = 960, 270
BAYER4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], dtype=np.float32) / 16.0


def _bayer(h: int, w: int) -> np.ndarray:
    return np.tile(BAYER4, (h // 4 + 1, w // 4 + 1))[:h, :w]


def gen_bg_far() -> Canvas:
    c = Canvas(W_BG, H_BG)
    # --- sky: INK at the zenith, dithered toward NIGHT near the horizon
    ys = (np.arange(H_BG, dtype=np.float32) + 0.5) / H_BG
    bay = _bayer(H_BG, W_BG)
    t = np.clip((ys - 0.06) / 0.62, 0.0, 1.0)[:, None]
    c.p = np.where(bay < (t ** 1.4) * 0.9, NIGHT, INK).astype(np.int16)

    # --- moon
    moon = c.ellipse_mask(772.0, 58.0, 21.0, 21.0)
    c.paint(moon, AQUA)
    c.rim(moon, lit=MIST, shade=CYAN, lit_dir=(-1, -1), offset=5.0)
    for mx, my, mrx, mry in [(764, 53, 4.2, 3.2), (781, 63, 5.0, 4.0), (769, 70, 3.0, 2.2), (778, 48, 2.2, 1.8)]:
        c.ellipse(mx, my, mrx, mry, CYAN, where=moon)
    c.px(757, 49, MIST)
    c.px(758, 49, MIST)

    # --- stars
    r = rng(5002)
    stars = 0
    while stars < 120:
        sx = float(r.uniform(0, W_BG))
        sy = float(r.uniform(6, 172))
        if (sx - 772) ** 2 + (sy - 58) ** 2 < 32 ** 2:
            continue
        kind = r.random()
        ix, iy = int(sx), int(sy)
        if kind < 0.72:
            c.px(ix, iy, CYAN)
        elif kind < 0.92:
            c.px(ix, iy, AQUA)
        elif kind < 0.975:
            c.px(ix, iy, MIST)
        else:
            c.px(ix, iy, MIST)
            c.px(ix - 1, iy, CYAN)
            c.px(ix + 1, iy, CYAN)
            c.px(ix, iy - 1, CYAN)
            c.px(ix, iy + 1, CYAN)
        stars += 1

    # --- ridges (periodic in x for seamless horizontal scrolling)
    xs = np.arange(W_BG, dtype=np.float32)
    th = 2 * np.pi * xs / W_BG
    far_base = 190 + 11 * np.sin(2 * th + 0.4) + 6 * np.sin(5 * th + 1.7)
    tri_a = 1 - np.abs(((xs / 26.0 + 0.35) % 1.0) * 2 - 1)   # conifer spikes
    tri_b = 1 - np.abs(((xs / 44.0 + 0.80) % 1.0) * 2 - 1)
    spikes = np.where(tri_a > 0.58, (tri_a - 0.58) / 0.42 * 15, 0.0)
    spikes += np.where(tri_b > 0.72, (tri_b - 0.72) / 0.28 * 12, 0.0)
    far_top = far_base - spikes
    near_top = 228 + 10 * np.sin(3 * th + 2.2) + 5 * np.sin(7 * th + 0.9)

    for x in range(W_BG):
        y0 = int(round(float(far_top[x])))
        y1 = int(round(float(near_top[x])))
        c.p[max(0, min(H_BG, y0)):H_BG, x] = DUSK
    for x in range(W_BG):
        y1 = int(round(float(near_top[x])))
        c.p[max(0, min(H_BG, y1)):H_BG, x] = NIGHT

    # --- a few cyan motes drifting over the hills
    r = rng(5003)
    for _ in range(14):
        c.px(int(r.uniform(0, W_BG)), int(r.uniform(196, 232)), CYAN)
    return c


def _tree_template(seed: int, height: int, kind: str) -> Canvas:
    tw = 130
    t = Canvas(tw, height)
    cx = tw / 2.0
    r = rng(seed)
    if kind == "round":
        trunk_top = int(height * 0.36)
        t.rect(cx - 4, trunk_top, 8, height - trunk_top + 6, FOREST)
        blobs = [
            (cx + float(r.uniform(-5, 5)), height * 0.30 + float(r.uniform(-4, 4)),
             float(r.uniform(24, 32)), float(r.uniform(21, 28))),
            (cx + float(r.uniform(-30, -17)), height * float(r.uniform(0.42, 0.50)),
             float(r.uniform(18, 24)), float(r.uniform(16, 21))),
            (cx + float(r.uniform(17, 30)), height * float(r.uniform(0.40, 0.48)),
             float(r.uniform(18, 24)), float(r.uniform(16, 21))),
            (cx + float(r.uniform(-14, -4)), height * float(r.uniform(0.14, 0.20)),
             float(r.uniform(14, 20)), float(r.uniform(12, 17))),
            (cx + float(r.uniform(4, 16)), height * float(r.uniform(0.16, 0.24)),
             float(r.uniform(13, 19)), float(r.uniform(11, 16))),
        ]
        for bx, by, brx, bry in blobs:
            t.ellipse(bx, by, brx, bry, FOREST)
    else:
        trunk_top = int(height * 0.52)
        t.rect(cx - 3, trunk_top, 6, height - trunk_top + 6, FOREST)
        for i in range(3):
            top_y = height * (0.02 + 0.19 * i + float(r.uniform(-0.015, 0.015)))
            base_y = top_y + height * (0.35 + float(r.uniform(-0.03, 0.03)))
            half_w = 16 + 10 * i + float(r.uniform(-3, 3))
            t.poly([(cx, top_y), (cx + half_w, base_y), (cx - half_w, base_y)], FOREST)
    forest = t.p == FOREST
    t.rim(forest, lit=PINE, shade=FOREST, lit_dir=(-1, -1), offset=2.6)
    return t


def gen_bg_mid() -> Canvas:
    layer = Canvas(W_BG, H_BG)
    # back row: shorter, slimmer trees
    r = rng(5101)
    x = 18
    for i in range(11):
        h = int(r.integers(96, 130))
        tpl = _tree_template(5100 + i, h, "conifer" if i % 3 == 1 else "round")
        layer.blit_wrap(tpl, x - tpl.w // 2, 277 - h)
        x += 84 + int(r.integers(-8, 16))
    # front row: taller, darker silhouettes in front
    r = rng(5201)
    x = -8
    for i in range(9):
        h = int(r.integers(138, 186))
        tpl = _tree_template(5200 + i, h, "conifer" if i % 4 == 2 else "round")
        layer.blit_wrap(tpl, x - tpl.w // 2, 279 - h)
        x += 102 + int(r.integers(-10, 18))
    # ground band
    layer.rect(0, 262, W_BG, H_BG - 262, FOREST)
    # rim light along the top of the ground band in patches
    r = rng(5250)
    for _ in range(40):
        px = int(r.uniform(0, W_BG))
        w = int(r.integers(6, 26))
        for k in range(w):
            layer.px((px + k) % W_BG, 262, PINE)
    # fireflies
    r = rng(5300)
    for i in range(22):
        fx = int(r.uniform(0, W_BG))
        fy = int(r.uniform(118, 236))
        col = AQUA if i % 3 else CYAN
        layer.px(fx, fy, col)
        if i % 5 == 0:
            layer.px(fx + 1, fy, col)
    return layer


def _bush_template(seed: int, width: int, height: int) -> Canvas:
    t = Canvas(width, height)
    r = rng(seed)
    cx = width / 2.0
    count = 7
    for i in range(count):
        bx = cx + (i - (count - 1) / 2) * (width * 0.115) + float(r.uniform(-6, 6))
        prof = 1.0 - abs((i - (count - 1) / 2) / ((count - 1) / 2)) ** 1.6
        brx = float(r.uniform(20, 29))
        bry = float(r.uniform(19, 27)) * (0.62 + 0.52 * prof)
        by = height - bry * 0.55 - height * 0.10 * prof - float(r.uniform(0, 5))
        t.ellipse(bx, by, brx, bry, FOREST)
    t.rect(0, height - 16, width, 16, FOREST)
    forest = t.p == FOREST
    t.rim(forest, lit=PINE, shade=FOREST, lit_dir=(-1, -1), offset=2.6)
    return t


def _glow_mushroom(c: Canvas, x: int, y: int) -> None:
    """Tiny 3px cyan mushroom with a 1px stem, drawn at (x, y) base."""
    c.px(x, y, PINE)
    c.px(x, y - 1, PINE)
    c.px(x - 1, y - 2, CYAN)
    c.px(x, y - 2, AQUA)
    c.px(x + 1, y - 2, CYAN)
    c.px(x - 1, y - 3, CYAN)
    c.px(x, y - 3, MIST)
    c.px(x + 1, y - 3, CYAN)


def _glow_bud(c: Canvas, x: int, y: int) -> None:
    c.px(x, y, PINE)
    c.px(x, y - 1, GOLD)
    c.px(x, y - 2, CREAM)
    c.px(x + 1, y - 1, GOLD)


def gen_bg_near() -> Canvas:
    layer = Canvas(W_BG, H_BG)
    # back bushes
    r = rng(6001)
    x = 0
    i = 0
    while x < W_BG:
        w = int(r.integers(150, 205))
        h = int(r.integers(56, 86))
        tpl = _bush_template(6100 + i, w, h)
        layer.blit_wrap(tpl, x, 275 - h)
        x += int(w * 0.62)
        i += 1
    # second, lower row of bushes to fill the gaps
    r = rng(6051)
    x = 40
    i = 0
    while x < W_BG:
        w = int(r.integers(130, 175))
        h = int(r.integers(38, 58))
        tpl = _bush_template(6200 + i, w, h)
        layer.blit_wrap(tpl, x, 279 - h)
        x += int(w * 0.7) + 18
        i += 1
    layer.rect(0, 266, W_BG, H_BG - 266, FOREST)

    # grass blades rising from the floor
    r = rng(6301)
    for _ in range(28):
        bx = float(r.uniform(0, W_BG))
        hgt = int(r.integers(14, 32))
        lean = float(r.uniform(-5, 5))
        for j in range(hgt):
            t = j / max(1, hgt - 1)
            px = bx + lean * t * t
            py = 268 - j
            if t < 0.45:
                col = FOREST
            elif t < 0.78:
                col = PINE
            elif t < 0.94:
                col = LEAF
            else:
                col = LIME if r.random() < 0.4 else LEAF
            layer.px(int(px) % W_BG, py, col)

    # glowing accents on the bushes
    accents = [(86, 250), (214, 258), (352, 244), (468, 260), (604, 252), (731, 246), (842, 258), (938, 248)]
    for (ax, ay) in accents:
        _glow_mushroom(layer, ax, ay)
    for (ax, ay) in [(150, 246), (402, 252), (668, 248), (890, 244)]:
        _glow_bud(layer, ax, ay)
    return layer


# =========================================================================== FONT
# 5x7 glyphs for ASCII 32..126, laid out 16 columns in 6x8 cells (5x7 glyph + 1px gap).

FONT_CELL_W, FONT_CELL_H = 6, 8
FONT_COLS = 16
FONT_FIRST = 32

FONT_5X7 = [
    (0x00, 0x00, 0x00, 0x00, 0x00),  # space
    (0x00, 0x00, 0x5F, 0x00, 0x00),  # !
    (0x00, 0x07, 0x00, 0x07, 0x00),  # "
    (0x14, 0x7F, 0x14, 0x7F, 0x14),  # #
    (0x24, 0x2A, 0x7F, 0x2A, 0x12),  # $
    (0x23, 0x13, 0x08, 0x64, 0x62),  # %
    (0x36, 0x49, 0x55, 0x22, 0x50),  # &
    (0x00, 0x05, 0x03, 0x00, 0x00),  # '
    (0x00, 0x1C, 0x22, 0x41, 0x00),  # (
    (0x00, 0x41, 0x22, 0x1C, 0x00),  # )
    (0x14, 0x08, 0x3E, 0x08, 0x14),  # *
    (0x08, 0x08, 0x3E, 0x08, 0x08),  # +
    (0x00, 0x50, 0x30, 0x00, 0x00),  # ,
    (0x08, 0x08, 0x08, 0x08, 0x08),  # -
    (0x00, 0x60, 0x60, 0x00, 0x00),  # .
    (0x20, 0x10, 0x08, 0x04, 0x02),  # /
    (0x3E, 0x51, 0x49, 0x45, 0x3E),  # 0
    (0x00, 0x42, 0x7F, 0x40, 0x00),  # 1
    (0x42, 0x61, 0x51, 0x49, 0x46),  # 2
    (0x21, 0x41, 0x45, 0x4B, 0x31),  # 3
    (0x18, 0x14, 0x12, 0x7F, 0x10),  # 4
    (0x27, 0x45, 0x45, 0x45, 0x39),  # 5
    (0x3C, 0x4A, 0x49, 0x49, 0x30),  # 6
    (0x01, 0x71, 0x09, 0x05, 0x03),  # 7
    (0x36, 0x49, 0x49, 0x49, 0x36),  # 8
    (0x06, 0x49, 0x49, 0x29, 0x1E),  # 9
    (0x00, 0x36, 0x36, 0x00, 0x00),  # :
    (0x00, 0x56, 0x36, 0x00, 0x00),  # ;
    (0x08, 0x14, 0x22, 0x41, 0x00),  # <
    (0x14, 0x14, 0x14, 0x14, 0x14),  # =
    (0x00, 0x41, 0x22, 0x14, 0x08),  # >
    (0x02, 0x01, 0x51, 0x09, 0x06),  # ?
    (0x32, 0x49, 0x79, 0x41, 0x3E),  # @
    (0x7E, 0x11, 0x11, 0x11, 0x7E),  # A
    (0x7F, 0x49, 0x49, 0x49, 0x36),  # B
    (0x3E, 0x41, 0x41, 0x41, 0x22),  # C
    (0x7F, 0x41, 0x41, 0x22, 0x1C),  # D
    (0x7F, 0x49, 0x49, 0x49, 0x41),  # E
    (0x7F, 0x09, 0x09, 0x09, 0x01),  # F
    (0x3E, 0x41, 0x49, 0x49, 0x7A),  # G
    (0x7F, 0x08, 0x08, 0x08, 0x7F),  # H
    (0x00, 0x41, 0x7F, 0x41, 0x00),  # I
    (0x20, 0x40, 0x41, 0x3F, 0x01),  # J
    (0x7F, 0x08, 0x14, 0x22, 0x41),  # K
    (0x7F, 0x40, 0x40, 0x40, 0x40),  # L
    (0x7F, 0x02, 0x0C, 0x02, 0x7F),  # M
    (0x7F, 0x04, 0x08, 0x10, 0x7F),  # N
    (0x3E, 0x41, 0x41, 0x41, 0x3E),  # O
    (0x7F, 0x09, 0x09, 0x09, 0x06),  # P
    (0x3E, 0x41, 0x51, 0x21, 0x5E),  # Q
    (0x7F, 0x09, 0x19, 0x29, 0x46),  # R
    (0x46, 0x49, 0x49, 0x49, 0x31),  # S
    (0x01, 0x01, 0x7F, 0x01, 0x01),  # T
    (0x3F, 0x40, 0x40, 0x40, 0x3F),  # U
    (0x1F, 0x20, 0x40, 0x20, 0x1F),  # V
    (0x3F, 0x40, 0x38, 0x40, 0x3F),  # W
    (0x63, 0x14, 0x08, 0x14, 0x63),  # X
    (0x07, 0x08, 0x70, 0x08, 0x07),  # Y
    (0x61, 0x51, 0x49, 0x45, 0x43),  # Z
    (0x00, 0x7F, 0x41, 0x41, 0x00),  # [
    (0x02, 0x04, 0x08, 0x10, 0x20),  # \
    (0x00, 0x41, 0x41, 0x7F, 0x00),  # ]
    (0x04, 0x02, 0x01, 0x02, 0x04),  # ^
    (0x40, 0x40, 0x40, 0x40, 0x40),  # _
    (0x00, 0x01, 0x02, 0x04, 0x00),  # `
    (0x20, 0x54, 0x54, 0x54, 0x78),  # a
    (0x7F, 0x48, 0x44, 0x44, 0x38),  # b
    (0x38, 0x44, 0x44, 0x44, 0x20),  # c
    (0x38, 0x44, 0x44, 0x48, 0x7F),  # d
    (0x38, 0x54, 0x54, 0x54, 0x18),  # e
    (0x08, 0x7E, 0x09, 0x01, 0x02),  # f
    (0x0C, 0x52, 0x52, 0x52, 0x3E),  # g
    (0x7F, 0x08, 0x04, 0x04, 0x78),  # h
    (0x00, 0x44, 0x7D, 0x40, 0x00),  # i
    (0x20, 0x40, 0x44, 0x3D, 0x00),  # j
    (0x7F, 0x10, 0x28, 0x44, 0x00),  # k
    (0x00, 0x41, 0x7F, 0x40, 0x00),  # l
    (0x7C, 0x04, 0x18, 0x04, 0x78),  # m
    (0x7C, 0x08, 0x04, 0x04, 0x78),  # n
    (0x38, 0x44, 0x44, 0x44, 0x38),  # o
    (0x7C, 0x14, 0x14, 0x14, 0x08),  # p
    (0x08, 0x14, 0x14, 0x18, 0x7C),  # q
    (0x7C, 0x08, 0x04, 0x04, 0x08),  # r
    (0x48, 0x54, 0x54, 0x54, 0x20),  # s
    (0x04, 0x3F, 0x44, 0x40, 0x20),  # t
    (0x3C, 0x40, 0x40, 0x20, 0x7C),  # u
    (0x1C, 0x20, 0x40, 0x20, 0x1C),  # v
    (0x3C, 0x40, 0x30, 0x40, 0x3C),  # w
    (0x44, 0x28, 0x10, 0x28, 0x44),  # x
    (0x0C, 0x50, 0x50, 0x50, 0x3C),  # y
    (0x44, 0x64, 0x54, 0x4C, 0x44),  # z
    (0x00, 0x08, 0x36, 0x41, 0x00),  # {
    (0x00, 0x00, 0x7F, 0x00, 0x00),  # |
    (0x00, 0x41, 0x36, 0x08, 0x00),  # }
    (0x08, 0x04, 0x08, 0x10, 0x08),  # ~
]
assert len(FONT_5X7) == 95, len(FONT_5X7)


def gen_font() -> tuple[Canvas, dict]:
    rows = (len(FONT_5X7) + FONT_COLS - 1) // FONT_COLS
    c = Canvas(FONT_COLS * FONT_CELL_W, rows * FONT_CELL_H)
    for idx, glyph in enumerate(FONT_5X7):
        col, row = idx % FONT_COLS, idx // FONT_COLS
        ox, oy = col * FONT_CELL_W, row * FONT_CELL_H
        for gx in range(5):
            bits = glyph[gx]
            for gy in range(7):
                if bits & (1 << gy):
                    c.px(ox + gx, oy + gy, MIST)
    meta = {
        "file": "lumina_font.png",
        "cellW": FONT_CELL_W,
        "cellH": FONT_CELL_H,
        "glyphW": 5,
        "glyphH": 7,
        "first": FONT_FIRST,
        "last": FONT_FIRST + len(FONT_5X7) - 1,
        "count": len(FONT_5X7),
        "cols": FONT_COLS,
        "rows": rows,
        "color": PALETTE[MIST],
    }
    return c, meta


# =========================================================================== ASSEMBLY & VERIFICATION

SPRITE_SPECS = {
    # name: (frame_w, frame_h, expected_frame_count)
    "hero": (32, 32, 18),
    "slime": (24, 24, 6),
    "moth": (24, 24, 4),
    "plant": (24, 24, 4),
    "luckybox": (16, 16, 3),
    "spore": (16, 16, 4),
    "boss": (48, 48, 4),
    "portal": (32, 48, 4),
    "checkpoint": (16, 32, 2),
    "heart": (16, 16, 2),
    "child": (32, 32, 2),
    "tiles": (16, 16, 10),
    "cave_wall": (32, 32, 1),
    "bg_far": (W_BG, H_BG, 1),
    "bg_mid": (W_BG, H_BG, 1),
    "bg_near": (W_BG, H_BG, 1),
}

REQUIRED_FRAMES = {
    "hero": [f"idle_{i}" for i in range(4)] + [f"run_{i}" for i in range(6)]
            + ["jump_0", "jump_1", "fall_0", "hurt_0", "glow_0", "glow_1", "die_0", "die_1"],
    "slime": [f"walk_{i}" for i in range(4)] + ["cower_0", "cower_1"],
    "moth": [f"fly_{i}" for i in range(4)],
    "plant": ["idle_0", "idle_1", "shoot_0", "shoot_1"],
    "luckybox": ["idle_0", "idle_1", "used"],
    "spore": [f"spin_{i}" for i in range(4)],
    "boss": ["idle_0", "idle_1", "hurt_0", "hurt_1"],
    "portal": [f"loop_{i}" for i in range(4)],
    "checkpoint": ["off", "on"],
    "heart": ["full", "empty"],
    "child": ["idle_0", "idle_1"],
    "tiles": ["ground_top", "ground_mid", "brick", "oneway", "reveal_solid", "reveal_silhouette",
              "thorn", "deco_1", "deco_2", "deco_3"],
    "cave_wall": ["cave_wall_0"],
    "bg_far": ["bg_far_0"],
    "bg_mid": ["bg_mid_0"],
    "bg_near": ["bg_near_0"],
}

ATLAS_ORDER = ["hero", "slime", "moth", "plant", "luckybox", "spore", "boss", "portal", "checkpoint",
               "heart", "child", "tiles", "cave_wall", "bg_far", "bg_mid", "bg_near"]


def build_all() -> dict:
    for d in (SPRITES_DIR, FONTS_DIR, FLOW_DIR):
        d.mkdir(parents=True, exist_ok=True)

    atlas: dict = {}

    def add_sprite(name: str, sheet: Canvas, frames: dict) -> None:
        save_png(sheet, SPRITES_DIR / f"{name}.png", PALETTE)
        atlas[name] = {"file": f"{name}.png", "frames": frames}

    sheet, frames = gen_hero()
    add_sprite("hero", sheet, frames)
    sheet, frames = gen_slime()
    add_sprite("slime", sheet, frames)
    sheet, frames = gen_moth()
    add_sprite("moth", sheet, frames)
    sheet, frames = gen_plant()
    add_sprite("plant", sheet, frames)
    sheet, frames = gen_luckybox()
    add_sprite("luckybox", sheet, frames)
    sheet, frames = gen_spore()
    add_sprite("spore", sheet, frames)
    sheet, frames = gen_boss()
    add_sprite("boss", sheet, frames)
    sheet, frames = gen_portal()
    add_sprite("portal", sheet, frames)
    sheet, frames = gen_checkpoint()
    add_sprite("checkpoint", sheet, frames)
    sheet, frames = gen_heart()
    add_sprite("heart", sheet, frames)
    sheet, frames = gen_child()
    add_sprite("child", sheet, frames)

    sheet, frames = gen_tiles()
    add_sprite("tiles", sheet, frames)
    save_png(gen_cave_wall(), SPRITES_DIR / "cave_wall.png", PALETTE)
    atlas["cave_wall"] = {"file": "cave_wall.png",
                          "frames": {"cave_wall_0": {"x": 0, "y": 0, "w": 32, "h": 32}}}
    write_json({"tile": 16, "columns": 8, "rows": 2, "frameW": 16, "frameH": 16, "frames": frames},
               SPRITES_DIR / "tiles.json")

    for name, fn in (("bg_far", gen_bg_far), ("bg_mid", gen_bg_mid), ("bg_near", gen_bg_near)):
        img = fn()
        save_png(img, SPRITES_DIR / f"{name}.png", PALETTE)
        atlas[name] = {"file": f"{name}.png",
                       "frames": {f"{name}_0": {"x": 0, "y": 0, "w": W_BG, "h": H_BG}}}

    atlas_doc = {
        "meta": {"tile": 16, "hero": 32, "frameW": 32, "frameH": 32},
        "images": {k: atlas[k] for k in ATLAS_ORDER},
    }
    write_json(atlas_doc, SPRITES_DIR / "atlas.json")

    font_img, font_meta = gen_font()
    save_png(font_img, FONTS_DIR / "lumina_font.png", PALETTE)
    write_json(font_meta, FONTS_DIR / "lumina_font.json")
    return atlas_doc


def _check_palette(path: Path) -> tuple[bool, str]:
    from PIL import Image

    img = Image.open(path).convert("RGBA")
    arr = np.array(img)
    alpha = arr[:, :, 3]
    if not np.all((alpha == 0) | (alpha == 255)):
        return False, "semi-transparent pixels present"
    allowed = {tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in PALETTE}
    opaque = arr[alpha == 255][:, :3]
    if len(opaque):
        uniq = {tuple(int(v) for v in row) for row in np.unique(opaque, axis=0)}
        extra = uniq - allowed
        if extra:
            return False, f"{len(extra)} off-palette colours, e.g. {sorted(extra)[:2]}"
    return True, ""


def verify(atlas_doc: dict | None = None) -> int:
    from PIL import Image

    errors: list[str] = []
    if atlas_doc is None:
        atlas_doc = json.loads((SPRITES_DIR / "atlas.json").read_text(encoding="utf-8"))

    # ---- atlas structure
    meta = atlas_doc.get("meta", {})
    if meta != {"tile": 16, "hero": 32, "frameW": 32, "frameH": 32}:
        errors.append(f"atlas meta mismatch: {meta}")
    images = atlas_doc.get("images", {})
    if set(images) != set(ATLAS_ORDER):
        errors.append(f"atlas image keys mismatch: {sorted(images)}")
    if list(images) != ATLAS_ORDER:
        errors.append("atlas image order differs from contract order")

    print("Hutan Lumina — procedural asset summary")
    print(f"{'file':<20} {'size':<11} {'frames':>6} {'bytes':>7}  status")
    print("-" * 62)
    total_frames = 0
    max_bytes = 0
    for name in ATLAS_ORDER:
        entry = images.get(name)
        if not entry:
            errors.append(f"atlas missing image {name}")
            continue
        fw, fh, count = SPRITE_SPECS[name]
        path = SPRITES_DIR / entry["file"]
        if not path.exists():
            errors.append(f"missing file {path.name}")
            continue
        size_bytes = path.stat().st_size
        max_bytes = max(max_bytes, size_bytes)
        with Image.open(path) as im:
            w, h = im.size
            mode = im.mode
        if w % fw or h % fh:
            errors.append(f"{name}: {w}x{h} not a multiple of frame {fw}x{fh}")
        frames = entry.get("frames", {})
        expected_names = REQUIRED_FRAMES[name]
        if list(frames) != expected_names:
            errors.append(f"{name}: frame names {sorted(frames)} != required {sorted(expected_names)}")
        if len(frames) != count:
            errors.append(f"{name}: {len(frames)} frames, expected {count}")
        cells = (w // fw) * (h // fh)
        if len(frames) > cells:
            errors.append(f"{name}: {len(frames)} frames overflow {cells} cells")
        for fname, r in frames.items():
            ok = (isinstance(r.get("x"), int) and isinstance(r.get("y"), int)
                  and isinstance(r.get("w"), int) and isinstance(r.get("h"), int)
                  and r["w"] == fw and r["h"] == fh
                  and 0 <= r["x"] and r["x"] + r["w"] <= w
                  and 0 <= r["y"] and r["y"] + r["h"] <= h)
            if not ok:
                errors.append(f"{name}.{fname}: bad rect {r}")
        if size_bytes >= SIZE_BUDGET:
            errors.append(f"{name}.png is {size_bytes} bytes (>= 100 KB)")
        pal_ok, pal_msg = _check_palette(path)
        if not pal_ok:
            errors.append(f"{name}.png: {pal_msg}")
        status = "OK" if not errors else "CHECK"
        print(f"{entry['file']:<20} {w}x{h:<6} {len(frames):>6} {size_bytes:>7}  {status}")
        total_frames += len(frames)

    # ---- tiles.json
    tiles_json_path = SPRITES_DIR / "tiles.json"
    if not tiles_json_path.exists():
        errors.append("tiles.json missing")
    else:
        tj = json.loads(tiles_json_path.read_text(encoding="utf-8"))
        if tj.get("tile") != 16 or tj.get("columns") != 8 or tj.get("rows") != 2:
            errors.append(f"tiles.json header mismatch: {tj.get('tile')}/{tj.get('columns')}/{tj.get('rows')}")
        if tj.get("frames") != images.get("tiles", {}).get("frames"):
            errors.append("tiles.json frames differ from atlas tiles frames")

    # ---- font
    font_png = FONTS_DIR / "lumina_font.png"
    font_json = FONTS_DIR / "lumina_font.json"
    font_size = 0
    if not font_png.exists() or not font_json.exists():
        errors.append("font files missing")
    else:
        fj = json.loads(font_json.read_text(encoding="utf-8"))
        font_size = font_png.stat().st_size
        max_bytes = max(max_bytes, font_size)
        with Image.open(font_png) as im:
            fw, fh = im.size
        if fj.get("cellW") != 6 or fj.get("cellH") != 8 or fj.get("first") != 32:
            errors.append(f"font json contract mismatch: {fj}")
        if fw != fj.get("cols", 0) * 6 or fh != fj.get("rows", 0) * 8:
            errors.append(f"font png {fw}x{fh} != cols*cellW x rows*cellH")
        if fj.get("count") != 95 or fj.get("last") != 126:
            errors.append("font must cover ASCII 32..126 (95 glyphs)")
        if font_size >= SIZE_BUDGET:
            errors.append(f"lumina_font.png is {font_size} bytes (>= 100 KB)")
        pal_ok, pal_msg = _check_palette(font_png)
        if not pal_ok:
            errors.append(f"lumina_font.png: {pal_msg}")
        print(f"{'lumina_font.png':<20} {fw}x{fh:<6} {fj.get('count', 0):>6} {font_size:>7}  OK")
        print(f"{'lumina_font.json':<20} {'':<11} {'':>6} {font_json.stat().st_size:>7}  cellW=6 cellH=8 first=32")

    # ---- cross checks
    for extra in ("atlas.json",):
        p = SPRITES_DIR / extra
        if not p.exists():
            errors.append(f"{extra} missing")
        else:
            try:
                json.loads(p.read_text(encoding="utf-8"))
            except Exception as exc:  # noqa: BLE001
                errors.append(f"{extra} does not parse: {exc}")
    for p in list(SPRITES_DIR.glob("*")) + list(FONTS_DIR.glob("*")):
        if p.is_file() and p.stat().st_size >= SIZE_BUDGET:
            errors.append(f"{p.name} is {p.stat().st_size} bytes (>= 100 KB)")

    print("-" * 62)
    print(f"atlas.json: {len(images)} images, {total_frames} frames; "
          f"largest file {max_bytes} bytes (< {SIZE_BUDGET})")
    if errors:
        print("VERIFY FAILED:")
        for err in errors:
            print(f"  - {err}")
        return 1
    print("VERIFY OK: dimensions are frame multiples, atlas covers every image/frame, "
          "all colours on-palette, every file < 100 KB")
    return 0


def main() -> int:
    atlas_doc = build_all()
    return verify(atlas_doc)


if __name__ == "__main__":
    raise SystemExit(main())


