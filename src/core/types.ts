export type LanguageCode = string;

export interface Word {
  id: string;
  /** The word shown to the player, in the language being practised from. */
  prompt: string;
  /** Accepted answers in the language being practised. */
  answers: string[];
  /** Quiz answers tolerate small spelling mistakes. */
  fuzzy?: boolean;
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
  /** A trivia level: prompts are questions, not translations, and answers are matched loosely. */
  quiz?: boolean;
  words: Word[];
}

export type LevelSummary = Pick<Level, 'id' | 'name' | 'worldId' | 'week'>;

/** Optional look of a world; anything left out falls back to the desert defaults. */
export interface WorldTheme {
  /** Field colours, centre then edge. */
  ground?: string[];
  /** Dune (wave) shade and highlight. */
  dune?: string[];
  /** Menu screen background, centre then edge. */
  screen?: string[];
  /** Button gradient, top then bottom, and border. */
  button?: string[];
  frame?: string;
}

export interface WorldInfo {
  id: string;
  name: string;
  theme?: WorldTheme;
  /** Emoji shown for worlds made by players. */
  icon?: string;
  /** Made by a player and stored on the server. */
  custom?: boolean;
}

export interface LevelProgress {
  levelId: string;
  completed: boolean;
  /** Word ids answered correctly at least once. */
  masteredWordIds: string[];
  correctCount: number;
  wrongCount: number;
}

export type ClassId = 'healer' | 'chronomancer' | 'tank' | 'mage' | 'berserker';

export interface WordStat {
  levelId: string;
  prompt: string;
  answer: string;
  /** Times the word's enemy was destroyed. */
  kills: number;
  /** Times the word's enemy reached the wall. */
  misses: number;
}

export interface LevelStat {
  plays: number;
  wins: number;
  kills: number;
  misses: number;
  /** Entries that matched no enemy. */
  wrongEntries: number;
  seconds: number;
}

export interface PlayerStats {
  /** Keyed by `levelId:wordId`. */
  words: Record<string, WordStat>;
  levels: Record<string, LevelStat>;
}

export type QuestKind = 'kill-any' | 'kill-type' | 'kill-boss' | 'clear-difficulty' | 'clear-levels';

export interface Quest {
  id: string;
  kind: QuestKind;
  /** The enemy type to destroy, for `kill-type`. */
  enemyType?: string;
  /** The difficulty to clear, for `clear-difficulty`. */
  difficulty?: number;
  target: number;
  progress: number;
  gold: number;
  exp: number;
  claimed: boolean;
}

export interface DailyQuests {
  /** Local calendar day the quests belong to. */
  day: string;
  quests: Quest[];
}

export interface PlayerProfile {
  id: string;
  name: string;
  /** Currency earned by destroying enemies. */
  gold: number;
  /** Purchased level per upgrade id (see core/upgrades.ts). */
  upgrades: Record<string, number>;
  progress: Record<string, LevelProgress>;
  /** Highest difficulty cleared per level id. */
  difficultyCleared: Record<string, number>;
  /** Difficulties whose first-clear gold has been claimed per level id. */
  difficultyRewards?: Record<string, number[]>;
  /** Total experience earned by slaying enemies; it sets the player's level. */
  exp?: number;
  /** The one class the player has bought, if any. */
  playerClass?: ClassId;
  /** World ids the player has chosen to see in the world picker; unset until they choose. */
  enabledWorlds?: string[];
  /** Enemy types the player has encountered. */
  seenEnemies?: string[];
  /** Ids of the artifacts the player has acquired. */
  artifacts?: string[];
  /** Ids of the artifacts currently equipped (at most MAX_ACTIVE_ARTIFACTS). */
  activeArtifacts?: string[];
  /** Icon chosen to represent the player. */
  avatar?: string;
  stats?: PlayerStats;
  /** Today's daily quests. */
  quests?: DailyQuests;
  /** Achievement ids earned by the player. */
  achievementIds?: string[];
  /** Achievement id whose title is shown above the base. */
  selectedTitleId?: string;
}
