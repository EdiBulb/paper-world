# Paper World · 종이 세상

Fold a sheet of paper with swipes, tap it, and watch your paper boat come alive and drift down a river in a tiny paper diorama.

This is **Phase 0** of a cozy sandbox game where everything you fold becomes a resident of your own little world. The goal of this phase is to answer one question: *does folding feel good enough that people want to fold again?*

## How to play

1. Pick a paper colour.
2. Swipe in the direction of the arrow to fold. Let go early and the paper springs back; go past ~40% and the fold lands.
3. After four folds you have a paper hat — tap it to open it into a boat.
4. Tap a boat to make it hop, drag sideways to look around, and fold another one.

## Tech

- **TypeScript + Vite**, **three.js** for rendering
- **Vitest** for the folding model
- No assets: geometry is generated in code, sounds are synthesised with the Web Audio API
- Deployed to GitHub Pages by a GitHub Actions workflow

## How the folding works

Folding is simulated, not pre-animated. The sheet is a stack of flat convex polygons (`PaperModel`).

1. **Split** – every face is cut by the crease line (Sutherland–Hodgman clipping).
2. **Animate** – faces on the moving side rotate about the crease in 3D, driven by swipe progress (`PaperView`).
3. **Land** – the flap is mirrored across the crease and restacked on top in reverse order, the way real paper layers flip.

Mirroring a polygon reverses its winding. The renderer draws one geometry with two materials — front-face only and back-face only — so the winding alone decides whether you see the coloured or the pale side of the paper. No per-face colour bookkeeping is needed.

A new pattern is just data (`src/paper/patterns.ts`): a crease line, a point on the moving side, a swipe direction and a label per step.

```
src/
├── paper/
│   ├── geometry2d.ts      # pure 2D maths: split, reflect, area
│   ├── PaperModel.ts      # fold state machine (no three.js — unit tested)
│   ├── PaperView.ts       # three.js rendering of the model
│   └── patterns.ts        # fold patterns (boat)
├── world/
│   ├── Diorama.ts         # river, trees, house, hills
│   └── Boats.ts           # boats drifting along the river curve
├── fx/Confetti.ts
├── audio.ts               # Web Audio sound effects
├── ui.ts                  # DOM overlay
└── main.ts                # game states, camera, input, loop
```

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # folding model tests
npm run build    # type-check + production build into dist/
```

## Roadmap

| Phase | Scope | Gate to move on |
| --- | --- | --- |
| 0 — Prototype | One boat pattern, swipe folding, river diorama | 4 of 5 testers want to fold again |
| 1 — MVP | Boat, plane, frog · two paper types · fold a house · day/night · local save | Testers come back the next day on their own |
| 2 — Expansion | Parts that add behaviour (wings, sail, legs) · daily paper · collection book · photo mode | Players make more custom friends than defaults |
| 3 — Connection | Paper-plane letters to other players' worlds · shared patterns · scan real origami | — |

## Known limitations

- The last move (opening the hat into a boat) is an animated transformation, not a simulated squash fold.
- Only valley folds through all layers are supported so far.
