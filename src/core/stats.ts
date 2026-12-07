import type { LevelStat, PlayerProfile, PlayerStats, Word, WordStat } from './types';

const EMPTY_LEVEL: LevelStat = { plays: 0, wins: 0, kills: 0, misses: 0, wrongEntries: 0, seconds: 0 };

/** What happened in one play of a level; folded into the profile's lifetime statistics when it ends. */
export interface RunStats {
  kills: number;
  misses: number;
  wrongEntries: number;
  seconds: number;
  wordKills: Record<string, number>;
  wordMisses: Record<string, number>;
}

export function emptyRun(): RunStats {
  return { kills: 0, misses: 0, wrongEntries: 0, seconds: 0, wordKills: {}, wordMisses: {} };
}

const bump = (counts: Record<string, number>, id: string) => {
  counts[id] = (counts[id] ?? 0) + 1;
};

export function recordKill(run: RunStats, word: Word): void {
  run.kills++;
  bump(run.wordKills, word.id);
}

/** An enemy reached the wall. */
export function recordMiss(run: RunStats, word: Word): void {
  run.misses++;
  bump(run.wordMisses, word.id);
}

export function accuracy(run: Pick<RunStats, 'kills' | 'wrongEntries'>): number {
  const total = run.kills + run.wrongEntries;
  return total === 0 ? 1 : run.kills / total;
}

/** Adds a finished run to the profile's lifetime statistics. */
export function commitRun(profile: PlayerProfile, levelId: string, words: readonly Word[], run: RunStats, won: boolean): PlayerProfile {
  const stats: PlayerStats = profile.stats ?? { words: {}, levels: {} };
  const wordStats: Record<string, WordStat> = { ...stats.words };
  for (const word of words) {
    const kills = run.wordKills[word.id] ?? 0;
    const misses = run.wordMisses[word.id] ?? 0;
    if (kills === 0 && misses === 0) continue;
    const key = `${levelId}:${word.id}`;
    const old = wordStats[key] ?? { levelId, prompt: word.prompt, answer: word.answers[0] ?? '', kills: 0, misses: 0 };
    wordStats[key] = { ...old, kills: old.kills + kills, misses: old.misses + misses };
  }
  const old = stats.levels[levelId] ?? EMPTY_LEVEL;
  const level: LevelStat = {
    plays: old.plays + 1,
    wins: old.wins + (won ? 1 : 0),
    kills: old.kills + run.kills,
    misses: old.misses + run.misses,
    wrongEntries: old.wrongEntries + run.wrongEntries,
    seconds: old.seconds + run.seconds,
  };
  return { ...profile, stats: { words: wordStats, levels: { ...stats.levels, [levelId]: level } } };
}

/** Words the player lets through most often, worst first. */
export function hardestWords(profile: PlayerProfile, limit = 10): (WordStat & { missRate: number })[] {
  return Object.values(profile.stats?.words ?? {})
    .filter((w) => w.misses > 0)
    .map((w) => ({ ...w, missRate: w.misses / (w.kills + w.misses) }))
    .sort((a, b) => b.missRate - a.missRate || b.misses - a.misses)
    .slice(0, limit);
}
