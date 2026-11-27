/**
 * Requests from residents, delivered as letters to the mailbox.
 * Pure rules — no DOM, no three.js. A request has no deadline and no penalty:
 * it sits in the mailbox until the world happens to satisfy it.
 */

export interface WorldFacts {
  /** Book entry id → colour it was revived in. */
  revived: Readonly<Record<string, string>>;
  boatColors: readonly string[];
  /** How many of each craft kind stand in the world. */
  crafts: Readonly<Record<string, number>>;
}

export interface Quest {
  readonly id: string;
  /** Book entry id of the resident who writes; the letter arrives once they're revived. */
  readonly from: string;
  readonly fromName: string;
  readonly letter: string;
  /** A quest that must be finished first. */
  readonly after?: string;
  readonly done: (w: WorldFacts) => boolean;
  /** What the resident says when it's done. */
  readonly thanks: string;
}

const count = (w: WorldFacts, kind: string) => w.crafts[kind] ?? 0;

export const QUESTS: readonly Quest[] = [
  {
    id: 'boat-friend',
    from: 'boat',
    fromName: '둥실이',
    letter: '혼자는 심심해. 다른 색 배를 한 척 더 접어 줄래?',
    done: (w) => new Set(w.boatColors).size >= 2,
    thanks: '이제 둘이서 둥실둥실. 고마워, 첫째.',
  },
  {
    id: 'frog-pond',
    from: 'frog',
    fromName: '폴짝이',
    letter: '개굴! 연못이 있었으면 좋겠어. 종이접기 책에서 연못을 접어 줘.',
    done: (w) => count(w, 'pond') >= 1 && count(w, 'frog') >= 1,
    thanks: '풍덩! 여기가 이제 내 자리야.',
  },
  {
    id: 'frog-choir',
    from: 'frog',
    fromName: '폴짝이',
    letter: '혼자 노래하면 쓸쓸해. 개구리 친구를 한 마리 더 접어 줘.',
    after: 'frog-pond',
    done: (w) => count(w, 'frog') >= 2,
    thanks: '개굴개굴! 저녁마다 같이 노래할게.',
  },
  {
    id: 'house-village',
    from: 'house',
    fromName: '집',
    letter: '집이 혼자 서 있으면 쓸쓸해 보여요. 세 채가 모이면 마을이 된대요.',
    done: (w) => count(w, 'house') >= 3,
    thanks: '창문마다 이웃이 보여요. 이제 마을이에요.',
  },
];

/** Sol's diary: one page opens for every four paper stars. */
export const DIARY: readonly string[] = ['할머니가 색종이를 한 묶음 사 주셨다. 백 장이나 된다!'];
export const STARS_PER_PAGE = 4;

/** Letters currently waiting in the mailbox (at most three, so it never looks like a backlog). */
export function openQuests(w: WorldFacts, completed: readonly string[]): Quest[] {
  if (!w.revived.mailbox) return [];
  return QUESTS.filter((q) => !completed.includes(q.id) && !!w.revived[q.from] && (!q.after || completed.includes(q.after))).slice(0, 3);
}

/** Open requests the world now satisfies. */
export function newlyDone(w: WorldFacts, completed: readonly string[]): Quest[] {
  return openQuests(w, completed).filter((q) => q.done(w));
}

export function stars(completed: readonly string[]): number {
  return QUESTS.filter((q) => completed.includes(q.id)).length;
}

export function diaryPages(completed: readonly string[]): string[] {
  return DIARY.slice(0, Math.floor(stars(completed) / STARS_PER_PAGE));
}
