import type { Level, LevelProgress, PlayerProfile, Word } from './types';

export function normalizeAnswer(text: string): string {
  return text.trim().toLocaleLowerCase();
}

export function isCorrect(word: Word, answer: string): boolean {
  const given = normalizeAnswer(answer);
  return word.answers.some((a) => normalizeAnswer(a) === given);
}

export function emptyProgress(levelId: string): LevelProgress {
  return { levelId, completed: false, masteredWordIds: [], correctCount: 0, wrongCount: 0 };
}

export function createProfile(id: string, name: string): PlayerProfile {
  return { id, name, gold: 0, upgrades: {}, progress: {}, difficultyCleared: {} };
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
