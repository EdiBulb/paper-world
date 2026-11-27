import { describe, expect, it } from 'vitest';
import { SAVE_KEY, SAVE_VERSION, loadSave, parseSave, writeSave, type SaveData } from './save';

const valid: SaveData = {
  version: SAVE_VERSION,
  color: '#e4574a',
  dollColor: '#5aa9e6',
  unlocked: 3,
  onPlain: true,
  built: true,
  player: { x: 1, z: -22 },
  boats: [{ color: '#f2b93b', u: 0.98, lane: 0.28 }],
  crafts: [
    { kind: 'tree', color: '#5fa452', x: 2, z: -24, facing: 0.5 },
    { kind: 'frog', color: '#42bf9b', x: -1, z: -25, facing: 3 },
  ],
  revived: { doll: '#5aa9e6', boat: '#f2b93b', tree: '#5fa452' },
  quests: ['boat-friend'],
  savedAt: 1764000000000,
};

/** A tiny in-memory Storage stand-in. */
function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('parseSave', () => {
  it('round-trips a valid save', () => {
    const store = memory();
    expect(writeSave(store, valid)).toBe(true);
    expect(loadSave(store)).toEqual(valid);
  });

  it('returns null for missing, broken or foreign data', () => {
    expect(parseSave(null)).toBeNull();
    expect(parseSave('not json')).toBeNull();
    expect(parseSave('[]')).toBeNull();
    expect(parseSave(JSON.stringify({ ...valid, version: 99 }))).toBeNull();
    expect(parseSave(JSON.stringify({ ...valid, player: { x: 'a', z: 0 } }))).toBeNull();
  });

  it('drops bad items instead of rejecting the whole save', () => {
    const raw = JSON.stringify({
      ...valid,
      crafts: [valid.crafts[0], { kind: 'dragon', color: '#ffffff', x: 0, z: 0, facing: 0 }, { kind: 'tree', color: 'red', x: 0, z: 0, facing: 0 }],
      boats: [null, valid.boats[0]],
    });
    const save = parseSave(raw)!;
    expect(save.crafts).toEqual([valid.crafts[0]]);
    expect(save.boats).toEqual(valid.boats);
  });

  it('rejects colours that could inject markup or CSS', () => {
    expect(parseSave(JSON.stringify({ ...valid, color: 'red;background:url(x)' }))).toBeNull();
  });

  it('clamps numbers into range', () => {
    const save = parseSave(JSON.stringify({ ...valid, unlocked: 0, boats: [{ color: '#ffffff', u: 7, lane: -9 }] }))!;
    expect(save.unlocked).toBe(1);
    expect(save.boats[0]).toEqual({ color: '#ffffff', u: 1, lane: -0.5 });
  });

  it('keeps only well-formed revived entries, and older saves without them still load', () => {
    const save = parseSave(JSON.stringify({ ...valid, revived: { tree: '#5fa452', 'BAD ID': '#ffffff', frog: 'green', __proto__x: 1 } }))!;
    expect(save.revived).toEqual({ tree: '#5fa452' });
    const { revived: _drop, ...older } = valid;
    expect(parseSave(JSON.stringify(older))!.revived).toEqual({});
    expect(parseSave(JSON.stringify({ ...valid, quests: ['ok-id', 5, '<script>'] }))!.quests).toEqual(['ok-id']);
  });

  it('survives storage that throws', () => {
    const angry = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); } };
    expect(loadSave(angry)).toBeNull();
    expect(writeSave(angry, valid)).toBe(false);
    expect(SAVE_KEY).toContain('paper-world');
  });
});
