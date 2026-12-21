# tests/test_pipeline.py
import numpy as np
from PIL import Image
from chroma import key_out
from quantize import quantize_sprite
PALETTE = ['#0b0a14','#161029','#241a3d','#3a2a5c','#0d2b22','#17553d','#2f8a54','#7fd66b','#35c7c0','#8ff5e0','#d6fbf2','#5c1f4f','#b83a8f','#ff7ad9','#f2c14e','#fff3c4']
def test_key_out_makes_corners_transparent_and_keeps_body():
    arr = np.zeros((64,64,3), np.uint8); arr[:] = (255,0,255)
    arr[20:44,20:44] = (47,138,84)
    out = np.array(key_out(Image.fromarray(arr)))
    assert out[0,0,3] == 0 and out[32,32,3] == 255
    assert tuple(out[32,32,:3]) == (47,138,84)
def test_key_out_unmixes_fringe():
    arr = np.zeros((16,16,3), np.uint8); arr[:] = (255,0,255)
    arr[4:12,4:12] = (47,138,84); arr[6,3] = (150,70,165)  # fringe: blend body+magenta
    out = np.array(key_out(Image.fromarray(arr)))
    assert out[6,3,3] == 255 and out[6,3,0] < 150  # tidak lagi keunguan
def test_quantize_hits_palette_and_target_size():
    arr = np.zeros((200,200,3), np.uint8); arr[:] = (255,0,255)
    arr[50:150,50:150] = (50,140,85)
    rgba = key_out(Image.fromarray(arr))
    out = np.array(quantize_sprite(rgba, PALETTE, 32, 32))
    assert out.shape[:2] == (32,32)
    hexes = set('#' + ''.join(f'{c:02x}' for c in px[:3]) for px in out.reshape(-1,4) if px[3])
    assert hexes <= set(PALETTE)


# --- extra coverage beyond the brief's three tests -------------------------


def test_key_out_clears_enclosed_key_component_of_area_20():
    arr = np.zeros((64, 64, 3), np.uint8); arr[:] = (47, 138, 84)
    arr[10:14, 10:15] = (255, 0, 255)  # 4x5 = 20 px hole inside the body
    out = np.array(key_out(Image.fromarray(arr)))
    assert out[11, 11, 3] == 0

    # an enclosed near-key speck smaller than 20 px is not flood-keyed; the
    # fringe un-mix keeps it opaque when the estimated coverage a >= 0.1
    small = np.zeros((32, 32, 3), np.uint8); small[:] = (47, 138, 84)
    small[8:11, 8:11] = (200, 150, 200)
    out2 = np.array(key_out(Image.fromarray(small)))
    assert out2[9, 9, 3] == 255


def test_pack_flow_cli_writes_sheet_atlas_and_contact(tmp_path):
    import json

    import pack_flow

    raw = []
    for i, color in enumerate([(47, 138, 84), (127, 214, 107)]):
        arr = np.zeros((64, 64, 3), np.uint8)
        arr[:] = (255, 0, 255)
        arr[16:48, 16:48] = color
        p = tmp_path / f"raw_{i}.png"
        Image.fromarray(arr).save(p)
        raw.append(str(p))

    sheet = tmp_path / "hero_flow.png"
    atlas = tmp_path / "atlas_flow.json"
    review = tmp_path / "batch1.png"
    rc = pack_flow.main([
        "--npm", raw[0], "--npm", raw[1], "--name", "hero",
        "--frame", "32x32", "--sheet", "8x1", "--labels", "idle_0,run_0",
        "--out", str(sheet), "--atlas", str(atlas), "--contact-sheet", str(review),
    ])
    assert rc == 0
    assert sheet.exists() and atlas.exists() and review.exists()
    img = Image.open(sheet)
    assert img.size == (256, 32)
    data = json.loads(atlas.read_text(encoding="utf-8"))
    frames = data["images"]["hero"]["frames"]
    assert frames["idle_0"] == {"x": 0, "y": 0, "w": 32, "h": 32}
    assert frames["run_0"] == {"x": 32, "y": 0, "w": 32, "h": 32}
