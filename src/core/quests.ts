import { isBoss, type EnemyType } from './battle';
import { addExp } from './experience';
import { FIRST_CLEAR_GOLD_PER_DIFFICULTY, addGold, unlockedDifficultyForProfile } from './game';
import type { DailyQuests, PlayerProfile, Quest, QuestKind } from './types';
import { upgradePercent } from './upgrades';

export const QUESTS_PER_DAY = 3;

const HUNTABLE: EnemyType[] = ['crawler', 'scarab', 'drone', 'wasp', 'wraith', 'golem', 'runner', 'carrier'];

/** Reward weight per quest kind. */
const KIND_REWARD: Record<QuestKind, number> = { 'kill-any': 1, 'kill-type': 1, 'kill-boss': 1.5, 'clear-difficulty': 1.5, 'clear-levels': 1 };

export type QuestEvent =
  | { kind: 'kill'; enemyType: EnemyType }
  | { kind: 'clear'; difficulty: number };

/** Local calendar day, e.g. "2026-12-11". */
export function todayKey(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Quest size and reward grow with the share of upgrades the player owns: 1 for none, 5 for everything. */
export function questScale(profile: PlayerProfile): number {
  return 1 + upgradePercent(profile) / 25;
}

/** The first-clear reward of the hardest difficulty the player has cleared. */
export function baseQuestGold(profile: PlayerProfile): number {
  const hardest = Math.max(1, ...Object.values(profile.difficultyCleared ?? {}));
  return FIRST_CLEAR_GOLD_PER_DIFFICULTY * hardest;
}

function makeQuest(profile: PlayerProfile, kind: QuestKind, index: number, rand: () => number): Quest {
  const scale = questScale(profile);
  const pct = upgradePercent(profile);
  const gold = Math.round(baseQuestGold(profile) * (1 + pct / 50) * KIND_REWARD[kind]);
  const reward = { gold, exp: gold, progress: 0, claimed: false };
  switch (kind) {
    case 'kill-any':
      return { id: `q${index}`, kind, target: Math.round(25 * scale), ...reward };
    case 'kill-type': {
      const seen = HUNTABLE.filter((t) => (profile.seenEnemies ?? []).includes(t));
      const pool = seen.length > 0 ? seen : (['crawler', 'scarab'] as EnemyType[]);
      return { id: `q${index}`, kind, enemyType: pool[Math.floor(rand() * pool.length)]!, target: Math.max(3, Math.round(8 * scale)), ...reward };
    }
    case 'kill-boss':
      return { id: `q${index}`, kind, target: 1 + Math.floor((scale - 1) / 2), ...reward };
    case 'clear-difficulty':
      return { id: `q${index}`, kind, difficulty: Math.max(1, unlockedDifficultyForProfile(profile) - Math.floor(rand() * 2)), target: 1, ...reward };
    case 'clear-levels':
      return { id: `q${index}`, kind, target: 1 + Math.round(scale), ...reward };
  }
}

/** Three different quests for `today`; the same player gets the same quests all day. */
export function generateDailyQuests(profile: PlayerProfile, today: string): DailyQuests {
  const rand = seededRandom(`${profile.id}:${today}`);
  const kinds = Object.keys(KIND_REWARD) as QuestKind[];
  const picked: QuestKind[] = [];
  while (picked.length < QUESTS_PER_DAY) {
    const kind = kinds.splice(Math.floor(rand() * kinds.length), 1)[0]!;
    picked.push(kind);
  }
  return { day: today, quests: picked.map((kind, i) => makeQuest(profile, kind, i, rand)) };
}

/** Rolls over to a fresh set of quests when the day has changed. */
export function ensureDailyQuests(profile: PlayerProfile, today: string = todayKey()): PlayerProfile {
  if (profile.quests?.day === today) return profile;
  return { ...profile, quests: generateDailyQuests(profile, today) };
}

function advances(quest: Quest, event: QuestEvent): boolean {
  if (event.kind === 'kill') {
    if (quest.kind === 'kill-any') return true;
    if (quest.kind === 'kill-type') return quest.enemyType === event.enemyType;
    return quest.kind === 'kill-boss' && isBoss(event.enemyType);
  }
  if (quest.kind === 'clear-levels') return true;
  return quest.kind === 'clear-difficulty' && event.difficulty >= (quest.difficulty ?? 1);
}

export function recordQuestEvent(profile: PlayerProfile, event: QuestEvent): PlayerProfile {
  const daily = profile.quests;
  if (!daily || !daily.quests.some((q) => q.progress < q.target && advances(q, event))) return profile;
  const quests = daily.quests.map((q) => (q.progress < q.target && advances(q, event) ? { ...q, progress: q.progress + 1 } : q));
  return { ...profile, quests: { ...daily, quests } };
}

export function isQuestDone(quest: Quest): boolean {
  return quest.progress >= quest.target;
}

/** Number of finished quests whose reward has not been collected. */
export function claimableQuests(profile: PlayerProfile): number {
  return profile.quests?.quests.filter((q) => isQuestDone(q) && !q.claimed).length ?? 0;
}

/** Pays out a finished quest once. */
export function claimQuest(profile: PlayerProfile, id: string): PlayerProfile {
  const daily = profile.quests;
  const quest = daily?.quests.find((q) => q.id === id);
  if (!daily || !quest || !isQuestDone(quest) || quest.claimed) return profile;
  const paid = addExp(addGold(profile, quest.gold), quest.exp);
  return { ...paid, quests: { ...daily, quests: daily.quests.map((q) => (q.id === id ? { ...q, claimed: true } : q)) } };
}

export function describeQuest(quest: Quest): string {
  switch (quest.kind) {
    case 'kill-any':
      return `Destroy ${quest.target} enemies`;
    case 'kill-type':
      return `Destroy ${quest.target} ${quest.enemyType ?? 'enemy'} enemies`;
    case 'kill-boss':
      return quest.target === 1 ? 'Defeat a boss' : `Defeat ${quest.target} bosses`;
    case 'clear-difficulty':
      return `Clear a level on difficulty ${quest.difficulty ?? 1}`;
    case 'clear-levels':
      return `Clear ${quest.target} levels`;
  }
}
