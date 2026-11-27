# Paper World · 종이 세상

A cozy sandbox game where everything you fold comes alive. The first thing you fold is **you** — a paper doll. Then you fold a boat, sail down the river as new sheets of land unfold like a pop-up book, and step off onto an open plain where you fold trees, houses and frogs to build your own village.

## How to play

1. **Fold yourself.** Pick a colour and swipe along the arrows. Let go early and the paper springs back; go past ~40% and the fold lands. Tap the finished doll to wake it up.
2. **Walk.** Tap the ground and your doll waddles there. Water and unopened land stop it.
3. **Fold a boat.** Tap *종이배 접기* — you fold right where you stand, over the world. The boat launches at the nearest bank.
4. **Sail.** Tap the boat to climb in. It drifts downstream, and closed pages of land unfold as you reach them. Tap a riverbank to hop off — including the far side.
5. **Build.** At the lake you step off onto *나의 들판*, a wide empty plain. Fold trees, houses and frogs; each appears just in front of you. Trees and houses stay put, frogs hop about.
6. **Rearrange.** Tap something you made to select it, then *옮기기* (tap an empty spot to hop it there) or *치우기* (tidy it away).
7. Drag sideways to turn the camera. Your world saves itself; *처음부터* starts over.

## Tech

- **TypeScript + Vite**, **three.js** for rendering
- **Vitest** for the folding model
- No assets: geometry is generated in code, sounds are synthesised with the Web Audio API
- Deployed to GitHub Pages by a GitHub Actions workflow

## Design notes

- **Folding over the world, not on a separate screen.** The fold overlay is its own scene and camera. Each frame draws the world, clears only the depth buffer, then draws the paper on top — so the world stays visible, dimmed, behind the sheet.
- **Pop-up book land.** Each sheet of land is a group pivoted on its near edge. Locked sheets stand upright showing a closed page; unlocking rotates the pivot flat, then pops the scenery up.
- **Patterns are data.** Doll, boat, tree, house and frog are each a list of creases (`patterns.ts`). A parameterised test folds every pattern and checks that no step is a no-op and the paper's area never changes.
- **Placement without overlap.** A placed thing becomes an obstacle; the next one searches outward for a spot clear of every obstacle by its own footprint.
- **Autosave you can't break.** The world is written to `localStorage` every couple of seconds and when the tab is hidden. On load, `parseSave` treats the data as untrusted: unknown kinds, bad colours or non-finite numbers drop that one item, and a wrong version drops the save — it never crashes the game (`save.test.ts`).
- **No pathfinding.** The doll walks in a straight line and stops at the first spot it can't stand on (water, an unopened edge, a prop). In a world this small that reads as natural, and it keeps movement trivial to reason about.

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
│   └── patterns.ts        # fold patterns (doll, boat, tree, house, frog)
├── world/
│   ├── World.ts           # sheets of land, river, lake, the plain, walkability
│   ├── Crafts.ts          # trees, houses and frogs the player folds
│   ├── Character.ts       # the paper doll: tap-to-walk, waddle, hops
│   └── Boats.ts           # boats you can board and ride downstream
├── fold/
│   └── FoldOverlay.ts     # folding on top of the world (own scene + camera)
├── fx/Confetti.ts
├── audio.ts               # Web Audio sound effects
├── save.ts                # save format, validation, localStorage (unit tested)
├── ui.ts                  # DOM overlay
└── main.ts                # game modes, follow camera, input, loop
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
| 0 — Prototype ✅ | One boat pattern, swipe folding, river diorama | 4 of 5 testers want to fold again |
| 0.2 ✅ | Fold yourself as a doll · tap to walk · ride boats · sheets of land that unfold | — |
| 0.3 ✅ | Open plain at the end of the river · fold trees, houses and frogs to build | — |
| 0.4 — You are here | Autosave · select, move and tidy away what you built | Testers want to keep building |
| 1 — MVP | Boat, plane, frog · two paper types · fold a house · day/night · local save | Testers come back the next day on their own |
| 2 — Expansion | Parts that add behaviour (wings, sail, legs) · daily paper · collection book · photo mode | Players make more custom friends than defaults |
| 3 — Connection | Paper-plane letters to other players' worlds · shared patterns · scan real origami | — |

## Known limitations

- The last move (opening the hat into a boat) is an animated transformation, not a simulated squash fold.
- Only valley folds through all layers are supported so far.
- Saves live in one browser on one device; there's no account or cloud sync.
