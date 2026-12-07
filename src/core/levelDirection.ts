import type { Level } from './types';

const LANGUAGE_NAMES: Record<string, string> = { sv: 'Swedish', en: 'English', es: 'Spanish', de: 'German', fr: 'French' };

export function languageName(code: string): string {
  return LANGUAGE_NAMES[code] ?? code.toUpperCase();
}

/**
 * The same level practised the other way round: the first answer becomes the prompt and the prompt the only answer.
 * Word ids get a suffix so statistics and mastery are kept apart per direction.
 */
export function reverseLevel(level: Level): Level {
  return {
    ...level,
    promptLanguage: level.answerLanguage,
    answerLanguage: level.promptLanguage,
    words: level.words.map((w) => ({ id: `${w.id}~r`, prompt: w.answers[0] ?? w.prompt, answers: [w.prompt] })),
  };
}

export function inDirection(level: Level, reverse: boolean): Level {
  return reverse && !level.quiz ? reverseLevel(level) : level;
}
