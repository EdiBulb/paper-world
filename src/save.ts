/**
 * Saving the world to localStorage. Kept free of three.js so the format and its
 * validation can be unit-tested. Anything read back is treated as untrusted:
 * a bad field drops that item (or the whole save), never crashes the game.
 */
export type CraftKind = 'tree' | 'house' | 'frog' | 'mailbox' | 'pond';

export const SAVE_KEY = 'paper-world/save';
export const SAVE_VERSION = 1;

export interface SavedBoat {
  color: string;
  u: number;
  lane: number;
}

export interface SavedCraft {
  kind: CraftKind;
  color: string;
  x: number;
  z: number;
  facing: number;
}

export interface SaveData {
  version: typeof SAVE_VERSION;
  /** Last paper colour the player picked. */
  color: string;
  dollColor: string;
  /** How many sheets of land are open (they open in order). */
  unlocked: number;
  onPlain: boolean;
  built: boolean;
  player: { x: number; z: number };
  boats: SavedBoat[];
  crafts: SavedCraft[];
  /** Book entry id → colour it was first revived in. */
  revived: Record<string, string>;
  /** Ids of finished requests. */
  quests: string[];
  savedAt: number;
}

const KINDS: readonly CraftKind[] = ['tree', 'house', 'frog', 'mailbox', 'pond'];
const COLOR = /^#[0-9a-f]{6}$/i;
const LIMIT = { boats: 20, crafts: 200 };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isColor = (v: unknown): v is string => typeof v === 'string' && COLOR.test(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const ENTRY_ID = /^[a-z0-9-]{1,32}$/;

function revived(v: unknown): Record<string, string> {
  if (!isObj(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, c] of Object.entries(v)) if (ENTRY_ID.test(k) && isColor(c)) out[k] = c;
  return out;
}

function boat(v: unknown): SavedBoat | null {
  if (!isObj(v) || !isColor(v.color) || !isNum(v.u) || !isNum(v.lane)) return null;
  return { color: v.color, u: Math.min(1, Math.max(0, v.u)), lane: Math.max(-0.5, Math.min(0.5, v.lane)) };
}

function craft(v: unknown): SavedCraft | null {
  if (!isObj(v) || !KINDS.includes(v.kind as CraftKind) || !isColor(v.color)) return null;
  if (!isNum(v.x) || !isNum(v.z) || !isNum(v.facing)) return null;
  return { kind: v.kind as CraftKind, color: v.color, x: v.x, z: v.z, facing: v.facing };
}

/** Parse and validate a stored save. Returns null for anything unusable. */
export function parseSave(raw: string | null): SaveData | null {
  if (!raw) return null;
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(v) || v.version !== SAVE_VERSION) return null;
  if (!isColor(v.color) || !isColor(v.dollColor) || !isNum(v.unlocked)) return null;
  if (!isObj(v.player) || !isNum(v.player.x) || !isNum(v.player.z)) return null;
  const boats = Array.isArray(v.boats) ? v.boats.map(boat).filter((b): b is SavedBoat => !!b).slice(0, LIMIT.boats) : [];
  const crafts = Array.isArray(v.crafts) ? v.crafts.map(craft).filter((c): c is SavedCraft => !!c).slice(0, LIMIT.crafts) : [];
  return {
    version: SAVE_VERSION,
    color: v.color,
    dollColor: v.dollColor,
    unlocked: Math.max(1, Math.floor(v.unlocked)),
    onPlain: v.onPlain === true,
    built: v.built === true,
    player: { x: v.player.x, z: v.player.z },
    boats,
    crafts,
    revived: revived(v.revived),
    quests: Array.isArray(v.quests) ? v.quests.filter((q): q is string => typeof q === 'string' && ENTRY_ID.test(q)).slice(0, 100) : [],
    savedAt: isNum(v.savedAt) ? v.savedAt : 0,
  };
}

/** localStorage, or null where it's blocked (private mode, sandboxed frames). */
export function storage(): Storage | null {
  try {
    const s = window.localStorage;
    s.getItem(SAVE_KEY);
    return s;
  } catch {
    return null;
  }
}

export function loadSave(store: Pick<Storage, 'getItem'> | null): SaveData | null {
  try {
    return parseSave(store?.getItem(SAVE_KEY) ?? null);
  } catch {
    return null;
  }
}

export function writeSave(store: Pick<Storage, 'setItem'> | null, data: SaveData): boolean {
  try {
    store?.setItem(SAVE_KEY, JSON.stringify(data));
    return !!store;
  } catch {
    return false; // quota exceeded or storage blocked
  }
}

export function clearSave(store: Pick<Storage, 'removeItem'> | null): void {
  try {
    store?.removeItem(SAVE_KEY);
  } catch {
    /* nothing to clear */
  }
}
