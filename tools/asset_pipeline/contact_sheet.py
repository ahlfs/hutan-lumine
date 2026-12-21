"""Build a labelled contact sheet (review PNG) from sprites or a packed sheet.

Used by pack_flow.py for docs/asset-review/batch1.png; also runnable standalone:

    python tools/asset_pipeline/contact_sheet.py --out docs/asset-review/batch1.png \
        --png hero=assets/raw/hero_idle.png --scale 4
"""
from __future__ import annotations

import sys
from pathlib import Path
from typing import Iterable, Sequence

from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, str(Path(__file__).resolve().parent))

from common import save_png  # noqa: E402

BG = (11, 10, 20)        # #0b0a14 ink
PANEL = (22, 16, 41)     # #161029 night
FG = (214, 251, 242)     # #d6fbf2 mist


def _load_font(size: int):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:  # Pillow < 10.1
        return ImageFont.load_default()


def make_contact_sheet(
    items: Iterable[dict | tuple],
    out_path: str | Path,
    scale: int = 4,
    max_width: int = 1280,
    pad: int = 12,
    label_height: int = 16,
    bg: tuple[int, int, int] = BG,
) -> Path:
    """Render labelled, zoomed sprites onto one PNG for manual review.

    `items` entries are dicts `{"label": str, "image": Image, "scale": int=scale}`
    (a `(label, image)` or `(label, image, scale)` tuple is accepted too).
    Items are laid out left-to-right and wrap at `max_width`.
    """
    norm = []
    for item in items:
        if isinstance(item, dict):
            img, label, s = item["image"], str(item.get("label", "")), int(item.get("scale", scale))
        else:
            label = str(item[0])
            img = item[1]
            s = int(item[2]) if len(item) > 2 else scale
        img = img.convert("RGBA")
        norm.append((label, img.resize((img.width * s, img.height * s), Image.NEAREST), s))
    if not norm:
        raise ValueError("contact sheet needs at least one item")

    rows: list[list[tuple[str, Image.Image, int]]] = []
    row: list[tuple[str, Image.Image, int]] = []
    used = 0
    for entry in norm:
        w = entry[1].width
        if row and used + pad + w > max_width:
            rows.append(row)
            row, used = [], 0
        used += (pad if used else 0) + w
        row.append(entry)
    if row:
        rows.append(row)

    font = _load_font(11)
    row_heights = [max(im.height for _, im, _ in r) + pad + label_height for r in rows]
    width = min(max_width, max(sum((pad if i else 0) + im.width for i, (_, im, _) in enumerate(r)) for r in rows) + pad * 2)
    height = sum(row_heights) + pad

    sheet = Image.new("RGB", (max(1, width), max(1, height)), bg)
    draw = ImageDraw.Draw(sheet)
    y = pad
    for r, rh in zip(rows, row_heights):
        x = pad
        for label, im, _ in r:
            # dim panel behind the sprite so transparent pixels read clearly
            draw.rectangle([x - 2, y - 2, x + im.width + 1, y + im.height + 1], fill=PANEL)
            sheet.paste(im, (x, y), im)
            if label:
                bbox = draw.textbbox((0, 0), label, font=font)
                tw = bbox[2] - bbox[0]
                tx = x + max(0, (im.width - tw) // 2)
                draw.text((tx, y + im.height + 2), label, fill=FG, font=font)
            x += im.width + pad
        y += rh

    out = Path(out_path)
    out.parent.mkdir(parents=True, exist_ok=True)
    save_png(sheet, out)
    return out


def items_from_sheet(sheet: Image.Image, frame_w: int, frame_h: int, labels: Sequence[str] | None = None, scale: int = 4):
    """Slice a packed sheet into row-major frames for the contact sheet."""
    cols, rows = sheet.width // frame_w, sheet.height // frame_h
    entries = []
    for i in range(cols * rows):
        col, row = i % cols, i // cols
        frame = sheet.crop((col * frame_w, row * frame_h, (col + 1) * frame_w, (row + 1) * frame_h))
        if frame.getextrema()[3][1] == 0:
            continue  # empty cell (fewer inputs than cells)
        label = labels[i] if labels and i < len(labels) else f"frame_{i}"
        entries.append({"label": label, "image": frame, "scale": scale})
    return entries


def main(argv: list[str] | None = None) -> int:
    import argparse

    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", required=True)
    ap.add_argument("--png", action="append", default=[], metavar="LABEL=PATH")
    ap.add_argument("--sheet", help="slice a packed sheet instead of using --png")
    ap.add_argument("--frame", default="32x32", help="frame WxH when using --sheet")
    ap.add_argument("--labels", help="comma-separated labels for --sheet")
    ap.add_argument("--scale", type=int, default=4)
    args = ap.parse_args(argv)

    entries = []
    if args.sheet:
        fw, fh = (int(v) for v in args.frame.lower().split("x"))
        labels = args.labels.split(",") if args.labels else None
        entries += items_from_sheet(Image.open(args.sheet), fw, fh, labels, args.scale)
    for spec in args.png:
        label, _, path = spec.partition("=")
        if not path:
            path, label = label, Path(label).stem
        entries.append({"label": label, "image": Image.open(path), "scale": args.scale})
    out = make_contact_sheet(entries, args.out, scale=args.scale)
    print(f"wrote {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
