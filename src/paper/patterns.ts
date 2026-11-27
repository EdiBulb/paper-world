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
  /** Paper colour offered first (the player can still pick another). */
  readonly suggestedColor?: string;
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

const halfDown = BOAT.steps[0];

/** Tree: two top corners to the centre for a pointed crown, then the bottom up. */
export const TREE: FoldPattern = {
  id: 'tree',
  name: '나무',
  suggestedColor: '#5fa452',
  sheet: BOAT.sheet,
  steps: [
    {
      line: { a: [-1, 0.4], d: [R, R] },
      movingSide: [-0.9, 1.3],
      swipe: [R, R],
      guide: [[-1.06, 0.34], [0.06, 1.46]],
      label: '왼쪽 위를 가운데로 접어요',
    },
    {
      line: { a: [1, 0.4], d: [R, -R] },
      movingSide: [0.9, 1.3],
      swipe: [-R, R],
      guide: [[1.06, 0.34], [-0.06, 1.46]],
      label: '오른쪽 위도 가운데로',
    },
    {
      line: { a: [0, -0.7], d: [1, 0] },
      movingSide: [0, -1.1],
      swipe: [0, -1],
      guide: [[-1.08, -0.7], [1.08, -0.7]],
      label: '아래를 위로 접어 올려요',
    },
  ],
};

/** House: fold in half, then two small corners down for the roof. */
export const HOUSE: FoldPattern = {
  id: 'house',
  name: '집',
  sheet: BOAT.sheet,
  steps: [
    halfDown,
    {
      line: { a: [-1, -0.5], d: [R, R] },
      movingSide: [-0.9, -0.05],
      swipe: [R, R],
      guide: [[-1.06, -0.56], [-0.44, 0.06]],
      label: '왼쪽 위를 접어 지붕을 만들어요',
    },
    {
      line: { a: [1, -0.5], d: [R, -R] },
      movingSide: [0.9, -0.05],
      swipe: [-R, R],
      guide: [[1.06, -0.56], [0.44, 0.06]],
      label: '오른쪽 위도 접어요',
    },
  ],
};

/** Frog: fold in half, both sides to the middle, then the bottom up for the back legs. */
export const FROG: FoldPattern = {
  id: 'frog',
  name: '개구리',
  suggestedColor: '#42bf9b',
  sheet: BOAT.sheet,
  steps: [
    halfDown,
    {
      line: { a: [-0.5, 0], d: [0, 1] },
      movingSide: [-0.8, -0.5],
      swipe: [1, 0],
      guide: [[-0.5, 0.08], [-0.5, -1.48]],
      label: '왼쪽을 가운데로 접어요',
    },
    {
      line: { a: [0.5, 0], d: [0, 1] },
      movingSide: [0.8, -0.5],
      swipe: [-1, 0],
      guide: [[0.5, 0.08], [0.5, -1.48]],
      label: '오른쪽도 가운데로',
    },
    {
      line: { a: [0, -0.9], d: [1, 0] },
      movingSide: [0, -1.2],
      swipe: [0, -1],
      guide: [[-0.58, -0.9], [0.58, -0.9]],
      label: '아래를 접어 뒷다리를 만들어요',
    },
  ],
};


/** Mailbox: fold in half, both sides to the middle, then the top down for the lid. */
export const MAILBOX: FoldPattern = {
  id: 'mailbox',
  name: '우체통',
  suggestedColor: '#e4574a',
  sheet: BOAT.sheet,
  steps: [
    halfDown,
    FROG.steps[1],
    FROG.steps[2],
    {
      line: { a: [0, -0.3], d: [1, 0] },
      movingSide: [0, -0.1],
      swipe: [0, 1],
      guide: [[-0.58, -0.3], [0.58, -0.3]],
      label: '위를 접어 뚜껑을 만들어요',
    },
  ],
};

/** Pond: fold all four corners in. */
export const POND: FoldPattern = {
  id: 'pond',
  name: '연못',
  suggestedColor: '#5aa9e6',
  sheet: BOAT.sheet,
  steps: [
    {
      line: { a: [-1, 0.8], d: [R, R] },
      movingSide: [-0.9, 1.3],
      swipe: [R, R],
      guide: [[-1.06, 0.74], [-0.34, 1.46]],
      label: '왼쪽 위 모서리를 접어요',
    },
    {
      line: { a: [1, 0.8], d: [R, -R] },
      movingSide: [0.9, 1.3],
      swipe: [-R, R],
      guide: [[1.06, 0.74], [0.34, 1.46]],
      label: '오른쪽 위 모서리도 접어요',
    },
    {
      line: { a: [-1, -0.8], d: [R, -R] },
      movingSide: [-0.9, -1.3],
      swipe: [R, -R],
      guide: [[-1.06, -0.74], [-0.34, -1.46]],
      label: '왼쪽 아래 모서리를 접어요',
    },
    {
      line: { a: [1, -0.8], d: [R, R] },
      movingSide: [0.9, -1.3],
      swipe: [-R, -R],
      guide: [[1.06, -0.74], [0.34, -1.46]],
      label: '마지막 모서리까지 접으면 연못!',
    },
  ],
};

export const ALL_PATTERNS = [DOLL, BOAT, MAILBOX, TREE, HOUSE, FROG, POND] as const;
