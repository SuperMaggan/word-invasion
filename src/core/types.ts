export type LanguageCode = string;

export interface Word {
  id: string;
  /** The word shown to the player, in the language being practised from. */
  prompt: string;
  /** Accepted answers in the language being practised. */
  answers: string[];
}

export interface Level {
  id: string;
  name: string;
  /** The world (e.g. a language) this level belongs to. */
  worldId: string;
  /** Each week brings a new set of words; weeks are played in order within a world. */
  week: number;
  promptLanguage: LanguageCode;
  answerLanguage: LanguageCode;
  words: Word[];
}

export type LevelSummary = Pick<Level, 'id' | 'name' | 'worldId' | 'week'>;

export interface WorldInfo {
  id: string;
  name: string;
}

export interface LevelProgress {
  levelId: string;
  completed: boolean;
  /** Word ids answered correctly at least once. */
  masteredWordIds: string[];
  correctCount: number;
  wrongCount: number;
}

export interface PlayerProfile {
  id: string;
  name: string;
  /** Currency earned by destroying enemies. */
  gold: number;
  /** Purchased level per upgrade id (see core/upgrades.ts). */
  upgrades: Record<string, number>;
  progress: Record<string, LevelProgress>;
  /** Highest difficulty (1-10) cleared per level id. */
  difficultyCleared: Record<string, number>;
}
