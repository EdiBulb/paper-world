import { describe, expect, it } from 'vitest';
import { polygonArea, reflect, signedArea, splitPolygon, type Vec2 } from './geometry2d';
import { PaperModel } from './PaperModel';
import { BOAT } from './patterns';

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
