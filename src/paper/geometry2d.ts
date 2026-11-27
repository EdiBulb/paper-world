/**
 * 2D helpers for flat folding. Everything here is pure and framework-free,
 * so it can be unit-tested without a WebGL context.
 */
export type Vec2 = readonly [number, number];

/** A crease: a point on the line and a unit direction along it. */
export interface Line {
  readonly a: Vec2;
  readonly d: Vec2;
}

const EPS = 1e-9;

/** Positive on the left of the line's direction, negative on the right. */
export function signedDistance(p: Vec2, { a, d }: Line): number {
  return d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0]);
}

/**
 * Splits a convex polygon by a line (Sutherland–Hodgman, both sides at once).
 * Vertex order is preserved, so the winding (and therefore which side of the
 * paper faces the camera) survives the split.
 */
export function splitPolygon(pts: readonly Vec2[], line: Line): [Vec2[], Vec2[]] {
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  for (let i = 0; i < pts.length; i++) {
    const cur = pts[i];
    const next = pts[(i + 1) % pts.length];
    const sc = signedDistance(cur, line);
    const sn = signedDistance(next, line);
    if (sc >= -EPS) left.push(cur);
    if (sc <= EPS) right.push(cur);
    const crosses = (sc > EPS && sn < -EPS) || (sc < -EPS && sn > EPS);
    if (crosses) {
      const t = sc / (sc - sn);
      const hit: Vec2 = [cur[0] + (next[0] - cur[0]) * t, cur[1] + (next[1] - cur[1]) * t];
      left.push(hit);
      right.push(hit);
    }
  }
  return [left, right];
}

/** Signed area: negative for clockwise polygons (y up). */
export function signedArea(pts: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    s += ax * by - bx * ay;
  }
  return s / 2;
}

export const polygonArea = (pts: readonly Vec2[]): number => Math.abs(signedArea(pts));

/** Mirror a point across the crease — where a folded point lands. */
export function reflect(p: Vec2, { a, d }: Line): Vec2 {
  const rx = p[0] - a[0];
  const ry = p[1] - a[1];
  const t = rx * d[0] + ry * d[1];
  return [a[0] + 2 * t * d[0] - rx, a[1] + 2 * t * d[1] - ry];
}

export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function bounds(polys: readonly (readonly Vec2[])[]): Bounds {
  const b: Bounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const poly of polys) {
    for (const [x, y] of poly) {
      b.minX = Math.min(b.minX, x);
      b.maxX = Math.max(b.maxX, x);
      b.minY = Math.min(b.minY, y);
      b.maxY = Math.max(b.maxY, y);
    }
  }
  return b;
}
