import { describe, expect, it } from 'vitest';
import type { Level } from '../core/types';
import { StaticLevelProvider } from './staticLevelProvider';

const level = (id: string, worldId: string, week: number): Level => ({
  id,
  name: id,
  worldId,
  week,
  promptLanguage: 'en',
  answerLanguage: 'sv',
  words: [],
});

describe('StaticLevelProvider', () => {
  it('orders levels by world order, then week', async () => {
    const provider = new StaticLevelProvider(
      [level('s1', 'spanish', 1), level('e2', 'english', 2), level('e10', 'english', 10), level('e1', 'english', 1)],
      [
        { id: 'english', name: 'English' },
        { id: 'spanish', name: 'Spanish' },
      ],
    );
    expect((await provider.list()).map((l) => l.id)).toEqual(['e1', 'e2', 'e10', 's1']);
  });
});
