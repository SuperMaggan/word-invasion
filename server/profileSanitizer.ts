import { MAX_DIFFICULTY } from '../src/core/difficulty';
import type { PlayerProfile } from '../src/core/types';
import { ARTIFACTS, CLASSES, MAX_ACTIVE_ARTIFACTS, UPGRADES } from '../src/core/upgrades';

export const MAX_GOLD = 1_000_000_000;
const MAX_KEYS = 500;
const MAX_KEY_LENGTH = 100;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const whole = (v: unknown, max: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0);

function strings(v: unknown, allowed?: (s: string) => boolean): string[] {
  if (!Array.isArray(v)) return [];
  const list = v.filter((s): s is string => typeof s === 'string' && s.length <= MAX_KEY_LENGTH && (!allowed || allowed(s)));
  return [...new Set(list)].slice(0, MAX_KEYS);
}

/** Capped copy of an object-valued field; its entries are kept as sent. */
function capped(v: unknown): Record<string, unknown> {
  if (!isRecord(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([k]) => k.length <= MAX_KEY_LENGTH).slice(0, MAX_KEYS));
}

/**
 * The server keeps whatever profile the client sends, so this keeps only known fields and clamps them
 * to what the game can produce. Returns null when the profile is not an object at all.
 */
export function sanitizeProfile(raw: unknown): PlayerProfile | null {
  if (!isRecord(raw) || typeof raw.id !== 'string') return null;
  const upgrades: Record<string, number> = {};
  for (const def of UPGRADES) {
    const level = whole(capped(raw.upgrades)[def.id], def.maxLevel);
    if (level > 0) upgrades[def.id] = level;
  }
  const difficultyCleared: Record<string, number> = {};
  for (const [level, d] of Object.entries(capped(raw.difficultyCleared))) {
    const value = whole(d, MAX_DIFFICULTY);
    if (value > 0) difficultyCleared[level] = value;
  }
  const difficultyRewards: Record<string, number[]> = {};
  for (const [level, rewards] of Object.entries(capped(raw.difficultyRewards))) {
    if (!Array.isArray(rewards)) continue;
    const values = [...new Set(rewards.map((d) => whole(d, MAX_DIFFICULTY)).filter((d) => d > 0))].slice(0, MAX_DIFFICULTY);
    if (values.length > 0) difficultyRewards[level] = values;
  }
  const artifacts = strings(raw.artifacts, (id) => ARTIFACTS.some((a) => a.id === id));
  const activeArtifacts = strings(raw.activeArtifacts, (id) => artifacts.includes(id)).slice(0, MAX_ACTIVE_ARTIFACTS);
  const profile: PlayerProfile = {
    id: raw.id.slice(0, MAX_KEY_LENGTH),
    name: typeof raw.name === 'string' ? raw.name.slice(0, MAX_KEY_LENGTH) : '',
    gold: whole(raw.gold, MAX_GOLD),
    upgrades,
    progress: capped(raw.progress) as PlayerProfile['progress'],
    difficultyCleared,
    difficultyRewards,
    artifacts,
    activeArtifacts,
  };
  const exp = whole(raw.exp, MAX_GOLD);
  if (exp > 0) profile.exp = exp;
  const playerClass = CLASSES.find((c) => c.id === raw.playerClass);
  if (playerClass) profile.playerClass = playerClass.id;
  if (Array.isArray(raw.enabledWorlds)) profile.enabledWorlds = strings(raw.enabledWorlds);
  if (Array.isArray(raw.seenEnemies)) profile.seenEnemies = strings(raw.seenEnemies);
  if (typeof raw.avatar === 'string') profile.avatar = raw.avatar.slice(0, 8);
  if (isRecord(raw.stats)) profile.stats = { words: capped(raw.stats.words), levels: capped(raw.stats.levels) } as PlayerProfile['stats'] & object;
  return profile;
}
