import { describe, expect, it } from 'vitest';
import { BOOK, canFold, entryForPattern, entryState, isComplete, progress, type BookProgress } from './book';
import { foldedSilhouette } from './paper/silhouette';
import { ALL_PATTERNS } from './paper/patterns';
import { hasBatchim, josa } from './korean';

const [ch1, ch2, ch3] = BOOK;
const start: BookProgress = { openLands: 1, revived: { doll: '#e4574a' } };

describe('book entries', () => {
  it('ids are unique', () => {
    const ids = BOOK.flatMap((c) => c.entries.map((e) => e.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every pattern in the game has exactly one entry, and every entry pattern exists', () => {
    for (const p of ALL_PATTERNS) expect(entryForPattern(p.id)?.pattern).toBe(p.id);
    const known = new Set<string>(ALL_PATTERNS.map((p) => p.id));
    for (const e of BOOK.flatMap((c) => c.entries)) if (e.pattern) expect(known.has(e.pattern)).toBe(true);
  });

  it('revived entries have a memo to reveal', () => {
    for (const e of BOOK.flatMap((c) => c.entries)) if (e.pattern) expect(e.memo.length).toBeGreaterThan(5);
  });
});

describe('entry states', () => {
  it('starts with only me revived and the boat ready', () => {
    expect(entryState(ch1, ch1.entries[0], start)).toBe('revived');
    expect(entryState(ch1, ch1.entries[1], start)).toBe('ready');
    expect(entryState(ch1, ch1.entries[2], start)).toBe('sleeping');
    expect(entryState(ch1, ch1.entries[4], start)).toBe('ready'); // the mailbox
    expect(entryState(ch3, ch3.entries[0], start)).toBe('locked');
  });

  it('a chapter opens with its land', () => {
    const p = { ...start, openLands: 3 };
    expect(entryState(ch3, ch3.entries[0], p)).toBe('ready');
    expect(entryState(ch2, ch2.entries[0], p)).toBe('sleeping');
  });

  it('nothing in a folded-up chapter can be folded, even if it was revived before', () => {
    const p = { openLands: 1, revived: { doll: '#e4574a', tree: '#5fa452' } };
    expect(canFold(ch3, ch3.entries[0], p)).toBe(false);
    expect(canFold(ch1, ch1.entries[2], p)).toBe(false); // sleeping: no pattern yet
  });

  it('the pond stays asleep until the frog who finds it is awake', () => {
    const pond = ch3.entries[3];
    expect(entryState(ch3, pond, { openLands: 3, revived: {} })).toBe('sleeping');
    expect(canFold(ch3, pond, { openLands: 3, revived: {} })).toBe(false);
    expect(entryState(ch3, pond, { openLands: 3, revived: { frog: '#42bf9b' } })).toBe('ready');
  });

  it('there is only one me', () => {
    expect(canFold(ch1, ch1.entries[0], start)).toBe(false);
    expect(canFold(ch1, ch1.entries[1], start)).toBe(true);
    expect(canFold(ch1, ch1.entries[1], { ...start, revived: { ...start.revived, boat: '#fff' } })).toBe(true);
  });

  it('counts progress and completion', () => {
    expect(progress(start)).toEqual({ revived: 1, total: 15 });
    expect(isComplete(start)).toBe(false);
    const all = Object.fromEntries(BOOK.flatMap((c) => c.entries).map((e) => [e.id, '#000000']));
    expect(isComplete({ openLands: 3, revived: all })).toBe(true);
  });
});

describe('folded silhouettes', () => {
  it.each(ALL_PATTERNS.map((p) => [p.id, p] as const))('%s folds to a drawable shape', (_id, pattern) => {
    const { faces, bounds } = foldedSilhouette(pattern);
    expect(faces.length).toBeGreaterThan(0);
    expect(bounds.maxX - bounds.minX).toBeGreaterThan(0.3);
    expect(bounds.maxY - bounds.minY).toBeGreaterThan(0.3);
    // folding shows the coloured side on top
    expect(faces.at(-1)!.front).toBe(true);
  });
});

describe('korean particles', () => {
  it('picks 이/가 by the final consonant', () => {
    expect(hasBatchim('집')).toBe(true);
    expect(hasBatchim('나무')).toBe(false);
    expect(josa('둥실이', '이', '가')).toBe('둥실이가');
    expect(josa('연못', '이', '가')).toBe('연못이');
    expect(josa('boat', '이', '가')).toBe('boat가');
  });
});
