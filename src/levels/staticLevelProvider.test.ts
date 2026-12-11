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
  it('provides at least 20 trivia questions in every numbered One Piece arc', async () => {
    const provider = new StaticLevelProvider();
    const arcs = (await provider.list()).filter((l) => l.worldId === 'onepiece');

    expect(arcs).toHaveLength(35);
    for (const [index, arc] of arcs.entries()) {
      expect(arc.name).toBe(`Arc ${index + 1}`);
      expect((await provider.get(arc.id))?.words.length).toBeGreaterThanOrEqual(20);
    }
  });

  it('orders levels by world order, then week', async () => {
    const provider = new StaticLevelProvider(
      [level('s1', 'spanish', 1), level('e2', 'english', 2), level('e10', 'english', 10), level('e1', 'english', 1)],
      [
        { id: 'english', name: 'English' },
        { id: 'spanish', name: 'Spanish' },
      ],
      false,
    );
    expect((await provider.list()).map((l) => l.id)).toEqual(['e1', 'e2', 'e10', 's1']);
  });
});
