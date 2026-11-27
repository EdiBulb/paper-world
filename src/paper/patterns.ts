import type { Line, Vec2 } from './geometry2d';

/** One fold in a pattern (도안). Coordinates are in sheet space: x right, y up. */
export interface FoldStep {
  /** The crease. `d` must be a unit vector. */
  readonly line: Line;
  /** Any point on the side of the crease that moves. */
  readonly movingSide: Vec2;
  /** Swipe direction in screen space (y down) that performs the fold. */
  readonly swipe: Vec2;
  /** Dashed guide drawn on the paper. */
  readonly guide: readonly [Vec2, Vec2];
  /** Instruction shown to the player. */
  readonly label: string;
}

export interface FoldPattern {
  readonly id: string;
  readonly name: string;
  /** Starting sheet, wound clockwise so the back of the paper faces up. */
  readonly sheet: readonly Vec2[];
  readonly steps: readonly FoldStep[];
}

const R = Math.SQRT1_2;

/**
 * Paper boat, simplified: fold in half, two corners to the centre line, brim up.
 * That gives the classic paper hat; the final "open into a boat" move is an
 * animated transformation rather than a simulated squash fold.
 */
export const BOAT: FoldPattern = {
  id: 'boat',
  name: '종이배',
  sheet: [
    [-1, 1.4],
    [1, 1.4],
    [1, -1.4],
    [-1, -1.4],
  ],
  steps: [
    {
      line: { a: [0, 0], d: [1, 0] },
      movingSide: [0, 0.7],
      swipe: [0, 1],
      guide: [[-1.08, 0], [1.08, 0]],
      label: '아래로 쓸어내려 반으로 접어요',
    },
    {
      line: { a: [0, 0], d: [R, R] },
      movingSide: [-0.72, -0.12],
      swipe: [R, R],
      guide: [[0.06, 0.06], [-1.06, -1.06]],
      label: '왼쪽 모서리를 가운데로 접어요',
    },
    {
      line: { a: [0, 0], d: [R, -R] },
      movingSide: [0.72, -0.12],
      swipe: [-R, R],
      guide: [[-0.06, 0.06], [1.06, -1.06]],
      label: '오른쪽 모서리도 가운데로',
    },
    {
      line: { a: [0, -1], d: [1, 0] },
      movingSide: [0, -1.2],
      swipe: [0, -1],
      guide: [[-1.08, -1], [1.08, -1]],
      label: '아랫단을 위로 접어 올려요',
    },
  ],
};

/**
 * Paper doll — the first thing every player folds, and who they play as.
 * Both sides to the centre, then the top corners down to make a pointed head.
 */
export const DOLL: FoldPattern = {
  id: 'doll',
  name: '종이 인형',
  sheet: BOAT.sheet,
  steps: [
    {
      line: { a: [-0.5, 0], d: [0, 1] },
      movingSide: [-0.8, 0],
      swipe: [1, 0],
      guide: [[-0.5, 1.48], [-0.5, -1.48]],
      label: '왼쪽을 가운데로 접어요',
    },
    {
      line: { a: [0.5, 0], d: [0, 1] },
      movingSide: [0.8, 0],
      swipe: [-1, 0],
      guide: [[0.5, 1.48], [0.5, -1.48]],
      label: '오른쪽도 가운데로 접어요',
    },
    {
      line: { a: [-0.5, 0.9], d: [R, R] },
      movingSide: [-0.45, 1.35],
      swipe: [R, R],
      guide: [[-0.56, 0.84], [0.06, 1.46]],
      label: '왼쪽 위를 접어 머리를 만들어요',
    },
    {
      line: { a: [0.5, 0.9], d: [R, -R] },
      movingSide: [0.45, 1.35],
      swipe: [-R, R],
      guide: [[0.56, 0.84], [-0.06, 1.46]],
      label: '오른쪽 위도 접어요',
    },
  ],
};

/** The silhouette a finished doll folds down to, used for the 3D character. */
export const DOLL_OUTLINE: readonly Vec2[] = [
  [-0.5, -1.4],
  [0.5, -1.4],
  [0.5, 0.9],
  [0, 1.4],
  [-0.5, 0.9],
];
