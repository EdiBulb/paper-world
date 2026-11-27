/**
 * The origami book: the world's story, the fold menu and the win condition in one.
 * Pure data and rules — no DOM, no three.js — so progress logic is unit-tested.
 *
 * Story: nine-year-old Sol folded a secret village into this book and left it in the
 * attic. Pressed flat between the pages, the residents went back to being sheets of
 * paper; folding them along Sol's old creases wakes them up.
 */

export interface BookEntry {
  /** Stable id; matches a fold pattern id when the pattern exists. */
  readonly id: string;
  readonly name: string;
  /** What it is, shown under the name (종이배, 강아지 …). */
  readonly kind: string;
  /** The fold pattern that revives this resident, or null if not in the game yet. */
  readonly pattern: string | null;
  /** Sol's note in the margin, revealed once the resident is revived. */
  readonly memo: string;
  /** Can this be folded again after the first time? (There is only one "me".) */
  readonly repeatable: boolean;
  /** Another resident who has to be awake first (they are the one who finds this one). */
  readonly after?: string;
}

export interface BookChapter {
  readonly title: string;
  /** The sheet of land this chapter belongs to; it opens with that land. */
  readonly land: number;
  readonly entries: readonly BookEntry[];
}

const entry = (
  id: string,
  name: string,
  kind: string,
  memo: string,
  pattern: string | null = null,
  repeatable = true,
  after?: string,
): BookEntry => ({ id, name, kind, memo, pattern, repeatable, after });

/** Chapters 1–3 of the full book (see the world bible for chapters 4–6 and the last page). */
export const BOOK: readonly BookChapter[] = [
  {
    title: '1장 · 시작 마을',
    land: 0,
    entries: [
      entry('doll', '나', '종이 인형', '맨 처음 접은 건 나를 닮은 인형이야. 내가 없을 때도 네가 여기 있어 줘.', 'doll', false),
      entry('boat', '둥실이', '종이배', '할머니가 제일 먼저 가르쳐 준 건 종이배. 개울에 띄우면 어디까지 갈까?', 'boat'),
      entry('dog', '콩이', '강아지', '콩이는 뭐든 물어 와. 양말도, 내 숙제도.'),
      entry('ball', '통통이', '종이 풍선', '입으로 후 불면 동그래져. 너무 세게 불면 터지니까 살살.'),
      entry('mailbox', '우체통', '빨간 상자', '할머니한테 편지를 쓰면 여기 넣었어. 답장은 늘 사탕이랑 같이 왔어.', 'mailbox'),
    ],
  },
  {
    title: '2장 · 꽃 들판',
    land: 1,
    entries: [
      entry('tulip', '튤립', '꽃', '빨강, 노랑, 분홍. 튤립은 색종이 색만큼 많아.'),
      entry('butterfly', '나풀이', '나비', '나비는 접어서 책 사이에 끼워 두면 진짜 납작해져.'),
      entry('rabbit', '깡총이', '토끼', '토끼는 귀를 길게 접어야 해. 짧으면 곰이 돼.'),
      entry('sparrow', '짹이', '참새', '참새는 전깃줄에 줄줄이 앉아. 나도 그 옆에 앉고 싶었어.'),
      entry('plane', '슝이', '종이비행기', '비행기는 코를 뾰족하게 접을수록 멀리 가. 교실 끝까지 갔어.'),
    ],
  },
  {
    title: '3장 · 나의 들판',
    land: 2,
    entries: [
      entry('tree', '나무', '풍경', '나무는 세 그루부터 숲이래. 숲이 되면 새가 온대.', 'tree'),
      entry('house', '집', '살림', '빨간 지붕은 할머니 집. 여름마다 마루에서 낮잠을 잤어.', 'house'),
      entry('frog', '폴짝이', '개구리', '엉덩이를 톡 누르면 폴짝! 비 오는 날을 제일 좋아해.', 'frog'),
      entry('pond', '연못', '풍경', '파란 색종이를 바닥에 깔면 그게 연못이야. 진짜야.', 'pond', true, 'frog'),
      entry('bridge', '다리', '살림', '긴 종이를 반으로 접어 세우면 다리. 개미도 건널 수 있어.'),
    ],
  },
];

export type EntryState = 'locked' | 'sleeping' | 'ready' | 'revived';

export interface BookProgress {
  /** How many sheets of land are open. */
  openLands: number;
  /** Entry id → the paper colour it was first revived in. */
  revived: Readonly<Record<string, string>>;
}

/**
 * - locked: its chapter's land is still folded up
 * - sleeping: the land is open but this resident can't be folded yet
 * - ready: can be folded for the first time
 * - revived: folded at least once
 */
export function entryState(chapter: BookChapter, e: BookEntry, p: BookProgress): EntryState {
  if (p.revived[e.id]) return 'revived';
  if (chapter.land >= p.openLands) return 'locked';
  if (e.after && !p.revived[e.after]) return 'sleeping';
  return e.pattern ? 'ready' : 'sleeping';
}

/** Can the player start folding this entry right now? */
export function canFold(chapter: BookChapter, e: BookEntry, p: BookProgress): boolean {
  if (!e.pattern || chapter.land >= p.openLands) return false;
  const s = entryState(chapter, e, p);
  return s === 'ready' || (s === 'revived' && e.repeatable);
}

export function progress(p: BookProgress): { revived: number; total: number } {
  const all = BOOK.flatMap((c) => c.entries);
  return { revived: all.filter((e) => p.revived[e.id]).length, total: all.length };
}

/** Every resident is back: the last chapter (a thousand cranes) can begin. */
export function isComplete(p: BookProgress): boolean {
  const { revived, total } = progress(p);
  return revived === total;
}

/** Which book entry a fold pattern revives. */
export function entryForPattern(patternId: string): BookEntry | undefined {
  return BOOK.flatMap((c) => c.entries).find((e) => e.pattern === patternId);
}
