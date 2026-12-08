import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WorldStore } from './worldStore';

const draft = {
  name: 'My <b>World</b>',
  icon: '🐉',
  preset: 'forest',
  levels: [{ name: 'Animals', promptLanguage: 'sv', answerLanguage: 'en', words: [{ prompt: 'hund', answers: ['dog'] }, { prompt: 'katt', answers: ['cat'] }, { prompt: 'häst', answers: ['horse', 'steed'] }] }],
};

describe('WorldStore', () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'worlds-'));
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('stores a sanitised world and reloads it after a restart', () => {
    const result = new WorldStore(dir).add(draft);
    if (!('world' in result)) throw new Error(result.error);
    expect(result.world.world.name).not.toMatch(/[<>]/);
    expect(result.world.world.custom).toBe(true);
    expect(result.world.levels[0]!.worldId).toBe(result.world.world.id);
    expect(new WorldStore(dir).list()).toHaveLength(1);
  });

  it('rejects worlds without enough words, with a message', () => {
    const bad = { ...draft, levels: [{ ...draft.levels[0]!, words: draft.levels[0]!.words.slice(0, 1) }] };
    expect(new WorldStore(dir).add(bad)).toHaveProperty('error');
    expect(new WorldStore(dir).add('nonsense')).toHaveProperty('error');
  });
});
