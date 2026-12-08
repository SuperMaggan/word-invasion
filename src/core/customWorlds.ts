import type { Level, WorldInfo, WorldTheme } from './types';

export const MAX_WORLD_NAME = 30;
export const MAX_LEVELS = 20;
export const MIN_WORDS = 3;
export const MAX_WORDS = 100;
export const MAX_TEXT = 80;
export const MAX_ANSWERS = 5;

/** Emoji a creator can pick to represent a world; the server only accepts these. */
export const WORLD_ICONS = [
  '🌍', '🏰', '🚀', '🐉', '🧙', '🎮', '⚽', '🎵', '🔬', '📚', '🍕', '🦖', '🏴‍☠️', '🧠', '🌋', '🌲',
  ...['gb', 'es', 'se', 'no', 'dk', 'fi', 'de', 'fr', 'it', 'ie', 'nl', 'be', 'at', 'pl', 'ua', 'ch', 'gr', 'tr', 'us', 'ca', 'mx', 'br', 'jp', 'cn', 'in'].map((code) => `flag-${code}`),
];

export const LANGUAGES = ['en', 'sv', 'es', 'de', 'fr'];

export interface ThemePreset {
  id: string;
  name: string;
  /** Swatch colour shown in the editor. */
  color: string;
  theme?: WorldTheme;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: 'desert', name: 'Desert', color: '#c9a063' },
  {
    id: 'ocean',
    name: 'Ocean',
    color: '#3f8fbf',
    theme: { ground: ['#5cc3e8', '#1f6fa3'], dune: ['rgba(10, 70, 130, 0.25)', 'rgba(255, 255, 255, 0.35)'], screen: ['#8fd4ee', '#3f8fbf'], button: ['#3a8fd0', '#1f5f9a', '#0f3050'], frame: '#1f5f9a' },
  },
  {
    id: 'forest',
    name: 'Forest',
    color: '#4c8f4a',
    theme: { ground: ['#7bc46a', '#2f6b34'], dune: ['rgba(20, 70, 25, 0.25)', 'rgba(220, 255, 200, 0.3)'], screen: ['#9bd58a', '#4c8f4a'], button: ['#4aa04a', '#2f6b34', '#173a1a'], frame: '#2f6b34' },
  },
  {
    id: 'volcano',
    name: 'Volcano',
    color: '#b8432a',
    theme: { ground: ['#6a3a30', '#2a1512'], dune: ['rgba(255, 90, 30, 0.2)', 'rgba(255, 190, 120, 0.25)'], screen: ['#d9744f', '#7a2a1c'], button: ['#e24a3a', '#a82a1e', '#5a1510'], frame: '#a82a1e' },
  },
  {
    id: 'snow',
    name: 'Snow',
    color: '#aac8e0',
    theme: { ground: ['#f2f8ff', '#b7cfe6'], dune: ['rgba(120, 150, 190, 0.25)', 'rgba(255, 255, 255, 0.6)'], screen: ['#e6f1fb', '#9db9d4'], button: ['#6f98c0', '#46698f', '#243a52'], frame: '#46698f' },
  },
  {
    id: 'night',
    name: 'Night',
    color: '#4a3f8f',
    theme: { ground: ['#4b4691', '#1d1a45'], dune: ['rgba(10, 10, 40, 0.3)', 'rgba(170, 160, 255, 0.25)'], screen: ['#7a6fd0', '#2e2766'], button: ['#7a5fd0', '#4a3a9a', '#231a55'], frame: '#4a3a9a' },
  },
];

export interface WordDraft {
  prompt: string;
  answers: string[];
}

export interface LevelDraft {
  name: string;
  promptLanguage: string;
  answerLanguage: string;
  quiz: boolean;
  words: WordDraft[];
}

export interface WorldDraft {
  name: string;
  icon: string;
  preset: string;
  levels: LevelDraft[];
}

/** A published world with all its levels, as stored on the server. */
export interface CustomWorld {
  world: WorldInfo;
  levels: Level[];
}

/** Turns a stored world back into an editable draft. */
export function draftOf({ world, levels }: CustomWorld): WorldDraft {
  const preset = THEME_PRESETS.find((p) => JSON.stringify(p.theme) === JSON.stringify(world.theme))?.id ?? 'desert';
  return {
    name: world.name,
    icon: world.icon ?? WORLD_ICONS[0]!,
    preset,
    levels: levels.map((l) => ({
      name: l.name,
      promptLanguage: l.promptLanguage,
      answerLanguage: l.answerLanguage,
      quiz: l.quiz === true,
      words: l.words.map((w) => ({ prompt: w.prompt, answers: w.answers })),
    })),
  };
}

/** Trims, collapses whitespace and drops characters that could be used to inject markup. */
export function cleanText(value: unknown, max = MAX_TEXT): string {
  if (typeof value !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return value.replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/**
 * Parses one word per line: `prompt = answer | other answer`.
 * Lines without a usable prompt and answer are ignored.
 */
export function parseWordLines(text: string): WordDraft[] {
  const words: WordDraft[] = [];
  for (const line of text.split(/\r?\n/)) {
    const at = line.indexOf('=');
    if (at < 0) continue;
    const prompt = cleanText(line.slice(0, at));
    const answers = line
      .slice(at + 1)
      .split('|')
      .map((a) => cleanText(a))
      .filter(Boolean)
      .slice(0, MAX_ANSWERS);
    if (prompt && answers.length > 0) words.push({ prompt, answers });
  }
  return words;
}

export function formatWordLines(words: WordDraft[]): string {
  return words.map((w) => `${w.prompt} = ${w.answers.join(' | ')}`).join('\n');
}

/** Returns the first problem with the draft, or null when it can be published. */
export function worldDraftError(draft: WorldDraft): string | null {
  if (!cleanText(draft.name, MAX_WORLD_NAME)) return 'Give the world a name.';
  if (draft.levels.length === 0) return 'Add at least one level.';
  if (draft.levels.length > MAX_LEVELS) return `A world can have at most ${MAX_LEVELS} levels.`;
  for (const [i, level] of draft.levels.entries()) {
    const label = cleanText(level.name) || `Level ${i + 1}`;
    if (!cleanText(level.name)) return `Level ${i + 1} needs a name.`;
    if (level.words.length < MIN_WORDS) return `"${label}" needs at least ${MIN_WORDS} words.`;
    if (level.words.length > MAX_WORDS) return `"${label}" can have at most ${MAX_WORDS} words.`;
  }
  return null;
}

/** Cleans untrusted input into a draft that is safe to store and render; null when it is not usable. */
export function sanitizeDraft(input: unknown): WorldDraft | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as Record<string, unknown>;
  if (!Array.isArray(raw.levels)) return null;
  const levels: LevelDraft[] = raw.levels.slice(0, MAX_LEVELS + 1).map((l: unknown) => {
    const level = (typeof l === 'object' && l !== null ? l : {}) as Record<string, unknown>;
    const words = (Array.isArray(level.words) ? level.words : []).slice(0, MAX_WORDS + 1).flatMap((w: unknown): WordDraft[] => {
      const word = (typeof w === 'object' && w !== null ? w : {}) as Record<string, unknown>;
      const prompt = cleanText(word.prompt);
      const answers = (Array.isArray(word.answers) ? word.answers : []).map((a: unknown) => cleanText(a)).filter(Boolean).slice(0, MAX_ANSWERS);
      return prompt && answers.length > 0 ? [{ prompt, answers }] : [];
    });
    const language = (value: unknown) => (typeof value === 'string' && LANGUAGES.includes(value) ? value : 'en');
    return { name: cleanText(level.name), promptLanguage: language(level.promptLanguage), answerLanguage: language(level.answerLanguage), quiz: level.quiz === true, words };
  });
  const icon = typeof raw.icon === 'string' && WORLD_ICONS.includes(raw.icon) ? raw.icon : WORLD_ICONS[0]!;
  const preset = typeof raw.preset === 'string' && THEME_PRESETS.some((p) => p.id === raw.preset) ? raw.preset : 'desert';
  return { name: cleanText(raw.name, MAX_WORLD_NAME), icon, preset, levels };
}

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);

/** Turns a validated draft into the world and levels the game plays; `suffix` keeps ids unique. */
export function buildCustomWorld(draft: WorldDraft, suffix: string, existingId?: string): CustomWorld {
  const id = existingId ?? `custom-${slug(draft.name) || 'world'}-${suffix}`;
  const theme = THEME_PRESETS.find((p) => p.id === draft.preset)?.theme;
  const world: WorldInfo = { id, name: draft.name, icon: draft.icon, custom: true, ...(theme ? { theme } : {}) };
  const levels: Level[] = draft.levels.map((l, i) => ({
    id: `${id}-week-${i + 1}`,
    name: l.name,
    worldId: id,
    week: i + 1,
    promptLanguage: l.promptLanguage,
    answerLanguage: l.answerLanguage,
    ...(l.quiz ? { quiz: true } : {}),
    words: l.words.map((w, n) => ({ id: `w${n + 1}`, prompt: w.prompt, answers: w.answers })),
  }));
  return { world, levels };
}
