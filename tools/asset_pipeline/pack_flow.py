"""Pack Flow-generated raw images into a palette-locked sprite sheet.

One raw PNG per frame: key out the #FF00FF background, quantize to the locked
16-colour palette at the frame size, tile into a sheet, write the atlas JSON
and a labelled contact sheet for manual review.

    python tools/asset_pipeline/pack_flow.py \
        --npm assets/raw/hero_idle.png --name hero --frame 32x32 --sheet 8x1 \
        --out public/assets/sprites/hero_flow.png

Multiple `--npm` inputs pack several frames into the same sheet; pass one
`--name` (frames become `<name>_0`, `<name>_1`, ...) or one `--name` per input.
Use `--labels a,b,c` to name the frames explicitly (e.g. idle_0,run_0,...).
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from chroma import key_out  # noqa: E402
from common import ROOT, grid_frames, load_palette, save_png, write_json  # noqa: E402
from contact_sheet import items_from_sheet, make_contact_sheet  # noqa: E402
from quantize import quantize_sprite  # noqa: E402


def parse_dims(spec: str) -> tuple[int, int]:
    try:
        a, b = spec.lower().replace("*", "x").split("x")
        w, h = int(a), int(b)
    except Exception as exc:  # noqa: BLE001
        raise argparse.ArgumentTypeError(f"expected WxH, got {spec!r}") from exc
    if w <= 0 or h <= 0:
        raise argparse.ArgumentTypeError(f"dimensions must be positive, got {spec!r}")
    return w, h


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--npm", action="append", dest="inputs", required=True, metavar="PNG", help="raw Flow PNG (one per frame); repeatable")
    ap.add_argument("--name", action="append", dest="names", default=[], metavar="NAME", help="asset name; repeatable (one per input) or single base name")
    ap.add_argument("--frame", default="32x32", type=parse_dims, metavar="WxH", help="frame size (default 32x32)")
    ap.add_argument("--sheet", default="8x1", type=parse_dims, metavar="COLSxROWS", help="sheet grid (default 8x1)")
    ap.add_argument("--labels", default=None, help="comma-separated frame labels, one per input")
    ap.add_argument("--out", required=True, help="output sheet PNG")
    ap.add_argument("--atlas", default=None, help="atlas JSON path (default: <out>.json)")
    ap.add_argument("--contact-sheet", default=None, help="review contact sheet PNG (default: docs/asset-review/<out stem>.png)")
    ap.add_argument("--no-contact", action="store_true", help="skip the contact sheet")
    ap.add_argument("--no-key", action="store_true", help="skip magenta key-out (for backgrounds without #FF00FF)")
    ap.add_argument("--scale", type=int, default=0, help="contact sheet zoom (default: auto, 4x up to 64px frames)")
    ap.add_argument("--palette", default=None, help="palette JSON (default assets/flow/palette.json)")
    return ap


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    fw, fh = args.frame
    cols, rows = args.sheet
    inputs = [Path(p) for p in args.inputs]
    if len(inputs) > cols * rows:
        raise SystemExit(f"{len(inputs)} inputs do not fit in a {cols}x{rows} sheet")

    names = list(args.names)
    if not names:
        names = [inputs[0].stem]
    if len(names) not in (1, len(inputs)):
        raise SystemExit(f"got {len(names)} --name values for {len(inputs)} inputs (need 1 or {len(inputs)})")

    labels = [s.strip() for s in args.labels.split(",")] if args.labels else None
    if labels and len(labels) != len(inputs):
        raise SystemExit(f"got {len(labels)} labels for {len(inputs)} inputs")

    if not labels:
        if len(inputs) == 1:
            labels = [names[0]]
        elif len(names) == 1:
            labels = [f"{names[0]}_{i}" for i in range(len(inputs))]
        else:
            labels = names

    palette = load_palette(args.palette)
    frames = []
    for src in inputs:
        if not src.exists():
            raise SystemExit(f"missing input: {src}")
        img = Image.open(src)
        if not args.no_key:
            img = key_out(img)
        frames.append(quantize_sprite(img, palette, fw, fh))

    sheet = Image.new("RGBA", (cols * fw, rows * fh), (0, 0, 0, 0))
    for i, frame in enumerate(frames):
        col, row = i % cols, i // cols
        sheet.paste(frame, (col * fw, row * fh))

    out = Path(args.out)
    save_png(sheet, out)

    asset_name = names[0] if len(names) == 1 else out.stem
    atlas_frames = grid_frames(cols * fw, rows * fh, fw, fh, labels)
    atlas = {
        "meta": {"frameW": fw, "frameH": fh, "cols": cols, "rows": rows, "source": "flow"},
        "images": {asset_name: {"file": out.name, "frames": atlas_frames}},
    }
    atlas_path = Path(args.atlas) if args.atlas else out.with_suffix(".json")
    write_json(atlas, atlas_path)

    print(f"sheet  {out} ({cols * fw}x{rows * fh}, {len(frames)} frames of {fw}x{fh})")
    print(f"atlas  {atlas_path}")

    if not args.no_contact:
        contact_path = Path(args.contact_sheet) if args.contact_sheet else ROOT / "docs" / "asset-review" / f"{out.stem}.png"
        scale = args.scale or (4 if max(fw, fh) <= 64 else 1)
        entries = items_from_sheet(sheet, fw, fh, labels, scale)
        make_contact_sheet(entries, contact_path, scale=scale)
        print(f"review {contact_path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
