import type { Level, LevelProgress, PlayerProfile, Word } from './types';
import { MAX_DIFFICULTY, unlockedDifficulty } from './difficulty';

export const FIRST_CLEAR_GOLD_PER_DIFFICULTY = 25;

/** Highest difficulty available across every level. */
export function unlockedDifficultyForProfile(profile: PlayerProfile): number {
  return unlockedDifficulty(Math.max(0, ...Object.values(profile.difficultyCleared ?? {})));
}

/** Records a level clear, awarding gold once for each level and difficulty combination. */
export function clearDifficulty(
  profile: PlayerProfile,
  levelId: string,
  difficulty: number,
): { profile: PlayerProfile; goldReward: number } {
  const clearedDifficulty = Math.max(1, Math.min(MAX_DIFFICULTY, Math.round(difficulty)));
  const previousCleared = Math.max(0, Math.min(MAX_DIFFICULTY, profile.difficultyCleared?.[levelId] ?? 0));
  const rewards = profile.difficultyRewards?.[levelId] ?? Array.from({ length: previousCleared }, (_, i) => i + 1);
  const firstClear = !rewards.includes(clearedDifficulty);
  const goldReward = firstClear ? FIRST_CLEAR_GOLD_PER_DIFFICULTY * clearedDifficulty : 0;
  return {
    profile: {
      ...profile,
      gold: profile.gold + goldReward,
      difficultyCleared: { ...profile.difficultyCleared, [levelId]: Math.max(previousCleared, clearedDifficulty) },
      difficultyRewards: {
        ...profile.difficultyRewards,
        [levelId]: firstClear ? [...rewards, clearedDifficulty] : rewards,
      },
    },
    goldReward,
  };
}

export function normalizeAnswer(text: string): string {
  return text.trim().toLocaleLowerCase();
}

/** Lowercase, without accents, spaces or punctuation. */
function squash(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = row;
  }
  return prev[b.length]!;
}

/** How many typos a quiz answer of this length forgives. */
const typoBudget = (length: number): number => (length >= 8 ? 2 : length >= 4 ? 1 : 0);

export function isCorrect(word: Word, answer: string): boolean {
  const given = normalizeAnswer(answer);
  if (word.answers.some((a) => normalizeAnswer(a) === given)) return true;
  if (!word.fuzzy) return false;
  const loose = squash(answer);
  return loose.length > 0 && word.answers.some((a) => {
    const target = squash(a);
    return editDistance(loose, target) <= typoBudget(target.length);
  });
}

/** Marks every word of a quiz level as fuzzy; other levels are returned untouched. */
export function prepareLevel(level: Level): Level {
  return level.quiz ? { ...level, words: level.words.map((w) => ({ ...w, fuzzy: w.fuzzy ?? true })) } : level;
}

export function emptyProgress(levelId: string): LevelProgress {
  return { levelId, completed: false, masteredWordIds: [], correctCount: 0, wrongCount: 0 };
}

export function createProfile(id: string, name: string): PlayerProfile {
  return { id, name, gold: 0, upgrades: {}, progress: {}, difficultyCleared: {} };
}

/**
 * Worlds the player has chosen to see. Until they choose, it is the first world plus any world they already have progress in.
 */
export function availableWorldIds(
  profile: PlayerProfile,
  worlds: readonly { id: string }[],
  levels: readonly { id: string; worldId: string }[],
): string[] {
  const chosen = profile.enabledWorlds;
  if (chosen) return worlds.filter((w) => chosen.includes(w.id)).map((w) => w.id);
  const played = new Set(levels.filter((l) => profile.progress[l.id]).map((l) => l.worldId));
  return worlds.filter((w, i) => i === 0 || played.has(w.id)).map((w) => w.id);
}

export function addGold(profile: PlayerProfile, amount: number): PlayerProfile {
  return { ...profile, gold: profile.gold + amount };
}

/** Returns a new profile with the answer applied; the input is not mutated. */
export function applyAnswer(
  profile: PlayerProfile,
  level: Level,
  word: Word,
  answer: string,
): PlayerProfile {
  const current = profile.progress[level.id] ?? emptyProgress(level.id);
  const correct = isCorrect(word, answer);
  const mastered =
    correct && !current.masteredWordIds.includes(word.id)
      ? [...current.masteredWordIds, word.id]
      : current.masteredWordIds;

  const next: LevelProgress = {
    ...current,
    masteredWordIds: mastered,
    correctCount: current.correctCount + (correct ? 1 : 0),
    wrongCount: current.wrongCount + (correct ? 0 : 1),
    // Finishing a level in either translation direction completes it, and it stays completed.
    completed: current.completed || level.words.every((w) => mastered.includes(w.id)),
  };
  return { ...profile, progress: { ...profile.progress, [level.id]: next } };
}

/** Marks every word of the level as mastered, e.g. after winning it in multiplayer. */
export function completeLevel(profile: PlayerProfile, level: Level): PlayerProfile {
  const current = profile.progress[level.id] ?? emptyProgress(level.id);
  const mastered = [...new Set([...current.masteredWordIds, ...level.words.map((w) => w.id)])];
  return { ...profile, progress: { ...profile.progress, [level.id]: { ...current, masteredWordIds: mastered, completed: true } } };
}

export function nextUnmasteredWord(profile: PlayerProfile, level: Level): Word | undefined {
  const mastered = profile.progress[level.id]?.masteredWordIds ?? [];
  return level.words.find((w) => !mastered.includes(w.id));
}

/** The first level, in order, the player has not completed; undefined if all are done. */
export function findContinueLevelId(
  profile: PlayerProfile,
  levels: readonly Pick<Level, 'id'>[],
): string | undefined {
  return levels.find((l) => !profile.progress[l.id]?.completed)?.id;
}
