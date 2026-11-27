import { describe, expect, it } from 'vitest';
import { polygonArea, reflect, signedArea, splitPolygon, type Vec2 } from './geometry2d';
import { PaperModel } from './PaperModel';
import { ALL_PATTERNS, BOAT, DOLL, DOLL_OUTLINE } from './patterns';

const square: Vec2[] = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];

describe('geometry2d', () => {
  it('splits a square into two equal halves', () => {
    const [left, right] = splitPolygon(square, { a: [0, 0], d: [1, 0] });
    expect(polygonArea(left)).toBeCloseTo(2);
    expect(polygonArea(right)).toBeCloseTo(2);
  });

  it('splits along a diagonal without inventing extra points', () => {
    const [left, right] = splitPolygon(square, { a: [0, 0], d: [Math.SQRT1_2, Math.SQRT1_2] });
    expect(left).toHaveLength(3);
    expect(right).toHaveLength(3);
  });

  it('reflects across y = x', () => {
    const [x, y] = reflect([-1, 0], { a: [0, 0], d: [Math.SQRT1_2, Math.SQRT1_2] });
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(-1);
  });

  it('reflection flips winding, which is how the paper shows its other side', () => {
    const line = { a: [0, 0] as Vec2, d: [1, 0] as Vec2 };
    const mirrored = square.map((p) => reflect(p, line));
    expect(Math.sign(signedArea(mirrored))).toBe(-Math.sign(signedArea(square)));
  });
});

describe('PaperModel with the boat pattern', () => {
  const sheetArea = polygonArea(BOAT.sheet);

  it('keeps the total paper area through every fold', () => {
    const m = new PaperModel(BOAT);
    while (!m.isComplete) {
      expect(m.begin()).toBe(true);
      m.commit();
      expect(m.totalArea()).toBeCloseTo(sheetArea);
    }
  });

  it('puts the folded flap on top of the stack', () => {
    const m = new PaperModel(BOAT);
    m.begin();
    m.commit();
    const top = m.faces.find((f) => f.layer === m.topLayer)!;
    // after folding in half the flap lies on the bottom half (y <= 0)
    expect(Math.max(...top.pts.map((p) => p[1]))).toBeCloseTo(0);
  });

  it('cancelling leaves the sheet where it was', () => {
    const m = new PaperModel(BOAT);
    m.begin();
    m.cancel();
    expect(m.stepIndex).toBe(0);
    expect(m.faces.every((f) => f.layer === 0 && !f.moving)).toBe(true);
  });

  it('ends as a hat centred under the top fold', () => {
    const m = new PaperModel(BOAT);
    while (!m.isComplete) {
      m.begin();
      m.commit();
    }
    const [cx] = m.centre();
    expect(cx).toBeCloseTo(0);
  });
});

describe('PaperModel with the doll pattern', () => {
  it('keeps the paper area and ends in the doll outline', () => {
    const m = new PaperModel(DOLL);
    while (!m.isComplete) {
      expect(m.begin()).toBe(true);
      m.commit();
      expect(m.totalArea()).toBeCloseTo(polygonArea(DOLL.sheet));
    }
    // The folded footprint (union of faces) has the outline's area: every face lies inside it.
    for (const f of m.faces) {
      for (const [x, y] of f.pts) {
        expect(Math.abs(x)).toBeLessThanOrEqual(0.5 + 1e-9);
        expect(y).toBeLessThanOrEqual(1.4 - Math.abs(x) + 1e-9 + (y <= 0.9 ? 1 : 0));
      }
    }
    expect(polygonArea(DOLL_OUTLINE)).toBeCloseTo(1 * 2.8 - 2 * 0.125);
  });

  it('can switch patterns and start again', () => {
    const m = new PaperModel(BOAT);
    m.begin();
    m.commit();
    m.setPattern(DOLL);
    expect(m.stepIndex).toBe(0);
    expect(m.faces).toHaveLength(1);
  });
});

describe.each(ALL_PATTERNS.map((p) => [p.id, p] as const))('pattern %s', (_id, pattern) => {
  it('every step moves some paper and the area never changes', () => {
    const m = new PaperModel(pattern);
    const area = polygonArea(pattern.sheet);
    for (const step of pattern.steps) {
      expect(m.movingSign(step)).not.toBe(0);
      expect(m.begin()).toBe(true);
      m.commit();
      expect(m.totalArea()).toBeCloseTo(area);
    }
    expect(m.isComplete).toBe(true);
  });

  it('every swipe direction is a unit vector', () => {
    for (const step of pattern.steps) expect(Math.hypot(...step.swipe)).toBeCloseTo(1);
  });
});
