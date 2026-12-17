# It Leans! A Friendly Robot Trying to Bake Bread

[![make.fun · u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![rank](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/aangerk/robot-bake-20261217/rank.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)
[![reward](https://make.fun/badge/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef/aangerk/robot-bake-20261217/reward.svg)](https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef)

A tiny, earnest kitchen robot, dusted in flour, proudly presents a
hilariously lopsided sourdough loaf. It leans. See the bounty:
https://make.fun/bounty/u-bryanphan-one-image-a-friendly-robot-trying-to-bake-febbcbef

## The picture

One warm, readable scene, built around a single visual punchline:

- **Comedic timing:** the loaf is a golden tower leaning hard to the
  right, crown drooping, one sagging cheek sliding past the edge of the
  tray, score slashes slipping downhill — and a tiny red flag planted
  in the top, because of course. A hanging sign delivers the verdict:
  "IT LEANS!"
- **Character charm:** the little coral robot stands on a stool to
  reach, both arms stretched along the tray, chef hat tilted, big
  hopeful eyes, open grin, rosy cheeks, a heart on its apron.
- **Flour everywhere:** face, hat, apron (with a handprint), shoes,
  the tipped-over sack labelled FLOUR, footprints, and a soft dusting
  in the spotlight. Even the cat got some.
- **Visual clarity:** one obvious diagonal (robot → tray → leaning
  loaf) against a quiet evening kitchen: string lights, a moon
  window, and a tiny cat tilting its head at exactly the loaf's angle.

## The program (`main.ts`)

A deterministic procedural illustration: a small signed-distance
rasteriser (ellipses, rounded rectangles, capsules, smooth blobs)
paints the scene into a 1024×1024 framebuffer, then a hand-rolled PNG
encoder (per-row Sub/Up/Paeth filters, zlib from the Node standard
library) writes `/output/entry.png` (or `$MAKEFUN_OUTPUT_DIR/entry.png`
when that variable is set, for local checks). Node standard library
only (`node:fs`, `node:path`, `node:zlib`), no network, no clock,
seeded pseudo-randomness: every run writes byte-identical output. A
gate self-check throws unless the PNG is exactly 1024×1024 and at
most 1 MiB.

## Licence

MIT — see `LICENSE`.
