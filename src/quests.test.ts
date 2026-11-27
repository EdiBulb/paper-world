import { describe, expect, it } from 'vitest';
import { BOOK } from './book';
import { QUESTS, diaryPages, newlyDone, openQuests, stars, type WorldFacts } from './quests';

const facts = (over: Partial<WorldFacts> = {}): WorldFacts => ({
  revived: { doll: '#e4574a', mailbox: '#e4574a' },
  boatColors: [],
  crafts: {},
  ...over,
});

describe('quests', () => {
  it('every quest is written by a resident in the book', () => {
    const ids = new Set(BOOK.flatMap((c) => c.entries.map((e) => e.id)));
    for (const q of QUESTS) expect(ids.has(q.from)).toBe(true);
    expect(new Set(QUESTS.map((q) => q.id)).size).toBe(QUESTS.length);
  });

  it('no letters arrive without a mailbox', () => {
    expect(openQuests(facts({ revived: { doll: '#e4574a', boat: '#e4574a' } }), [])).toEqual([]);
  });

  it('a resident writes only once revived', () => {
    expect(openQuests(facts(), [])).toEqual([]);
    const w = facts({ revived: { mailbox: '#e4574a', boat: '#e4574a' }, boatColors: ['#e4574a'] });
    expect(openQuests(w, []).map((q) => q.id)).toEqual(['boat-friend']);
    expect(newlyDone(w, [])).toEqual([]);
  });

  it('a second boat only counts in a different colour', () => {
    const revived = { mailbox: '#e4574a', boat: '#e4574a' };
    expect(newlyDone(facts({ revived, boatColors: ['#e4574a', '#e4574a'] }), [])).toEqual([]);
    expect(newlyDone(facts({ revived, boatColors: ['#e4574a', '#5aa9e6'] }), []).map((q) => q.id)).toEqual(['boat-friend']);
  });

  it("the frog's second letter waits for the first", () => {
    const w = facts({ revived: { mailbox: '#e4574a', frog: '#42bf9b' }, crafts: { frog: 2 } });
    expect(openQuests(w, []).map((q) => q.id)).toEqual(['frog-pond']);
    expect(newlyDone(w, [])).toEqual([]);
    expect(newlyDone(w, ['frog-pond']).map((q) => q.id)).toEqual(['frog-choir']);
  });

  it('four stars open the first diary page', () => {
    expect(stars(['boat-friend', 'unknown'])).toBe(1);
    expect(diaryPages(['boat-friend', 'frog-pond', 'frog-choir'])).toEqual([]);
    expect(diaryPages(QUESTS.map((q) => q.id))).toHaveLength(1);
  });
});
