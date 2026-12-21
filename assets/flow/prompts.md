# Hutan Lumina — Flow Asset Prompts (batch 1 + reusable)

Image source: Google Flow (image generation). Every raw output is saved to
`assets/raw/<name>_<pose>.png`, then packed with
`tools/asset_pipeline/pack_flow.py` (key-out magenta -> quantize to the locked
16-colour palette -> sheet + contact sheet).

## Locked palette (include in every prompt)

```
#0b0a14 #161029 #241a3d #3a2a5c #0d2b22 #17553d #2f8a54 #7fd66b
#35c7c0 #8ff5e0 #d6fbf2 #5c1f4f #b83a8f #ff7ad9 #f2c14e #fff3c4
```

Order (same as `assets/flow/palette.json` / `src/palette.ts`): ink, night, dusk,
violet, forest, pine, leaf, lime, cyan, aqua, mist, plum, orchid, pink, gold,
cream.

## Fixed block (append verbatim to every sprite prompt)

```
pixel art game sprite, side view, 32x32 logical size rendered at 1024x1024, crisp hard edges, no anti-aliasing, flat solid magenta background #FF00FF, no shadow, no text, centered, full body
```

## Hero — Lumina sprite

Character description:

> a small round bipedal forest spirit creature, moss-green body #2f8a54 with lime
> highlights #7fd66b, a glowing cyan core on its chest #35c7c0 with aqua glow
> #8ff5e0, yellow-gold eyes #f2c14e, dark ink outline #0b0a14

### Hero pose list

| pose key   | file                      | prompt pose phrase                                            |
|------------|---------------------------|---------------------------------------------------------------|
| `idle`     | `assets/raw/hero_idle.png`| standing idle, slight breathing tilt, facing right            |
| `run` (x6) | `assets/raw/hero_run_0.png` … `hero_run_5.png` | 6-frame run cycle, frame N of 6, side view running right, legs and arms alternating |
| `jump`     | `assets/raw/hero_jump.png`| jumping upward, legs tucked, arms raised                      |
| `fall`     | `assets/raw/hero_fall.png`| falling downward, arms out, body stretched                    |
| `hurt`     | `assets/raw/hero_hurt.png`| hit reaction, eyes squeezed shut, body recoiling backwards    |
| `glow`     | `assets/raw/hero_glow.png`| charging, chest core flaring bright cyan, full body glow      |

### Hero prompt

```
pixel art game sprite, side view, 32x32 logical size rendered at 1024x1024, crisp hard edges, no anti-aliasing, flat solid magenta background #FF00FF, no shadow, no text, centered, full body — a small round bipedal forest spirit creature ("Lumina"), side view facing right, moss-green body #2f8a54 with lime highlights #7fd66b, glowing cyan core on its chest #35c7c0 with aqua glow #8ff5e0, yellow-gold eyes #f2c14e, dark ink outline #0b0a14, single clean silhouette readable at 32x32 pixels. Pose: {pose phrase}. Colours restricted to palette: #0b0a14 #161029 #241a3d #3a2a5c #0d2b22 #17553d #2f8a54 #7fd66b #35c7c0 #8ff5e0 #d6fbf2 #5c1f4f #b83a8f #ff7ad9 #f2c14e #fff3c4.
```

Run once per pose (substitute the `{pose phrase}` from the pose list); for
`run` run six times with "frame N of 6" so the frames share one silhouette
scale. Do **not** ask Flow for a multi-frame sprite sheet — one image per frame
keeps the key-out and quantize step deterministic.

## Parallax far layer

```
wide pixel art parallax background far layer, nighttime bioluminescent forest silhouette, 960x270 composition, palette #0b0a14 #161029 #241a3d #3a2a5c #0d2b22 #17553d #2f8a54 #7fd66b #35c7c0 #8ff5e0 #d6fbf2 #5c1f4f #b83a8f #ff7ad9 #f2c14e #fff3c4, no characters, no text, seamless horizontal tiling
```

Additional guidance for the background: distant canopy and trunks only, darkest
ink/night bands at the top, soft cyan glow pockets near the horizon, no sharp
ground line and no solid black band along the bottom edge (it must tile
horizontally and blend into the mid layer). Save to
`assets/raw/parallax_far.png`; it is packed as a single frame at its native
aspect (960x270), not as a 32x32 sprite.

## Reusable template (later batches)

```
pixel art game sprite, side view, 32x32 logical size rendered at 1024x1024, crisp hard edges, no anti-aliasing, flat solid magenta background #FF00FF, no shadow, no text, centered, full body — {asset description, always naming palette hexes}. Pose: {pose}. Colours restricted to palette: {16 hex list}.
```

Rules that keep Flow output usable:
- Flat `#FF00FF` background only (no gradients) so chroma key-out is clean.
- One character per image, fully inside the frame, generous magenta margin.
- Mention the palette hexes in the prompt and keep the silhouette simple; the
  packer will quantize to the 16-colour palette regardless, but prompts that
  stay close to it lose fewer pixels to nearest-colour snapping.
- No ground shadow, no text, no frame, no watermark.
