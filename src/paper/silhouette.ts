import { bounds, signedArea, type Bounds, type Vec2 } from './geometry2d';
import { PaperModel } from './PaperModel';
import type { FoldPattern } from './patterns';

export interface SilhouetteFace {
  pts: Vec2[];
  layer: number;
  /** True when the coloured front of the paper faces the viewer. */
  front: boolean;
}

/**
 * Fold a pattern to the end, off-screen, and return its faces bottom-to-top.
 * The book draws these as icons, so every entry's picture is the real folded shape —
 * adding a pattern adds its icon for free.
 */
export function foldedSilhouette(pattern: FoldPattern): { faces: SilhouetteFace[]; bounds: Bounds } {
  const m = new PaperModel(pattern);
  while (!m.isComplete && m.begin()) m.commit();
  const faces = [...m.faces]
    .sort((a, b) => a.layer - b.layer)
    // The sheet starts clockwise (back up); a face that's been flipped an odd number of times is counter-clockwise.
    .map((f) => ({ pts: f.pts, layer: f.layer, front: signedArea(f.pts) > 0 }));
  return { faces, bounds: bounds(faces.map((f) => f.pts)) };
}
