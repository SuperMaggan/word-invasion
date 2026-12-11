import { describe, expect, it } from 'vitest';
import { addGold, applyAnswer, availableWorldIds, clearDifficulty, createProfile, findContinueLevelId, isCorrect, nextUnmasteredWord, prepareLevel, unlockedDifficultyForProfile } from './game';
import type { Level } from './types';

describe('availableWorldIds', () => {
  const worlds = [{ id: 'english' }, { id: 'spanish' }, { id: 'onepiece' }];
  const levels = [
    { id: 'e1', worldId: 'english' },
    { id: 's1', worldId: 'spanish' },
    { id: 'o1', worldId: 'onepiece' },
  ];

  it('defaults to the first world plus worlds already played', () => {
    const fresh = createProfile('p', 'P');
    expect(availableWorldIds(fresh, worlds, levels)).toEqual(['english']);
    const played = { ...fresh, progress: { o1: { levelId: 'o1', completed: false, masteredWordIds: [], correctCount: 1, wrongCount: 0 } } };
    expect(availableWorldIds(played, worlds, levels)).toEqual(['english', 'onepiece']);
  });

  it('uses the chosen worlds once set, in world order', () => {
    const chosen = { ...createProfile('p', 'P'), enabledWorlds: ['onepiece', 'spanish'] };
    expect(availableWorldIds(chosen, worlds, levels)).toEqual(['spanish', 'onepiece']);
  });
});

const level: Level = {
  id: 'l1',
  name: 'L1',
  worldId: 'w',
  week: 1,
  promptLanguage: 'en',
  answerLanguage: 'sv',
  words: [
    { id: 'a', prompt: 'house', answers: ['hus'] },
    { id: 'b', prompt: 'water', answers: ['vatten'] },
  ],
};

describe('isCorrect', () => {
  const quiz = { id: 'q', prompt: 'Captain?', answers: ['Luffy', 'Monkey D. Luffy'], fuzzy: true };

  it('forgives small typos, accents and spacing in quiz answers', () => {
    expect(isCorrect(quiz, 'luffi')).toBe(true);
    expect(isCorrect(quiz, 'monkey d luffy')).toBe(true);
    expect(isCorrect(quiz, 'zoro')).toBe(false);
  });

  it('stays exact for translation words', () => {
    expect(isCorrect({ ...quiz, fuzzy: false }, 'luffi')).toBe(false);
  });

  it('keeps explicitly strict answers exact when preparing quiz levels', () => {
    const strictLevel: Level = {
      ...level,
      id: 'facts',
      quiz: true,
      words: [{ id: 'q1', prompt: '1. Is an orange a fruit?', answers: ['1: yes'], fuzzy: false }],
    };
    const prepared = prepareLevel(strictLevel).words[0]!;
    expect(prepared.fuzzy).toBe(false);
    expect(isCorrect(prepared, '2: yes')).toBe(false);
    expect(isCorrect(prepared, '1: yes')).toBe(true);
  });
});

describe('game', () => {
  it('matches answers ignoring case and whitespace', () => {
    expect(isCorrect(level.words[0]!, '  HUS ')).toBe(true);
    expect(isCorrect(level.words[0]!, 'hu')).toBe(false);
  });

  it('continues at the first uncompleted level', () => {
    const levels = [{ id: 'l1' }, { id: 'l2' }, { id: 'l3' }];
    const done = (id: string) => ({ levelId: id, completed: true, masteredWordIds: [], correctCount: 0, wrongCount: 0 });
    const p = { ...createProfile('p', 'P'), progress: { l1: done('l1') } };
    expect(findContinueLevelId(p, levels)).toBe('l2');
    const all = { ...p, progress: { l1: done('l1'), l2: done('l2'), l3: done('l3') } };
    expect(findContinueLevelId(all, levels)).toBeUndefined();
  });

  it('adds gold without mutating the profile', () => {
    const p = createProfile('p', 'P');
    expect(addGold(p, 3).gold).toBe(3);
    expect(p.gold).toBe(0);
  });

  it('unlocks difficulties globally and rewards each level-difficulty clear only once', () => {
    const fresh = createProfile('p', 'P');
    const first = clearDifficulty(fresh, 'l1', 2);
    expect(first.goldReward).toBe(50);
    expect(first.profile.gold).toBe(50);
    expect(unlockedDifficultyForProfile(first.profile)).toBe(3);

    const anotherLevel = clearDifficulty(first.profile, 'l2', 2);
    expect(anotherLevel.goldReward).toBe(50);
    const replay = clearDifficulty(anotherLevel.profile, 'l1', 2);
    expect(replay.goldReward).toBe(0);
    expect(replay.profile.gold).toBe(100);
    expect(fresh.gold).toBe(0);
  });

  it('does not award first-clear gold for difficulties cleared before rewards were tracked', () => {
    const existing = { ...createProfile('p', 'P'), difficultyCleared: { l1: 2 } };
    const replay = clearDifficulty(existing, 'l1', 1);
    expect(replay.goldReward).toBe(0);
    expect(replay.profile.difficultyRewards?.l1).toEqual([1, 2]);
  });

  it('completes a level once all words are mastered, without mutating input', () => {
    const p0 = createProfile('p', 'P');
    const p1 = applyAnswer(p0, level, level.words[0]!, 'hus');
    expect(p0.progress).toEqual({});
    expect(nextUnmasteredWord(p1, level)?.id).toBe('b');
    const p2 = applyAnswer(p1, level, level.words[1]!, 'fel');
    expect(p2.progress['l1']?.wrongCount).toBe(1);
    expect(p2.progress['l1']?.completed).toBe(false);
    const p3 = applyAnswer(p2, level, level.words[1]!, 'vatten');
    expect(p3.progress['l1']?.completed).toBe(true);
  });
});
