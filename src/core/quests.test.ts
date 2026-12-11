import { describe, expect, it } from 'vitest';
import { claimQuest, claimableQuests, ensureDailyQuests, generateDailyQuests, questScale, recordQuestEvent } from './quests';
import { createProfile } from './game';
import { playerExp } from './experience';
import type { PlayerProfile } from './types';

const day = '2026-12-11';

describe('daily quests', () => {
  it('gives three different quests that stay the same all day', () => {
    const p = createProfile('user:a', 'A');
    const { quests } = generateDailyQuests(p, day);
    expect(quests).toHaveLength(3);
    expect(new Set(quests.map((q) => q.kind)).size).toBe(3);
    expect(generateDailyQuests(p, day).quests).toEqual(quests);
    expect(ensureDailyQuests(ensureDailyQuests(p, day), day).quests?.quests).toEqual(quests);
  });

  it('rolls over on a new day', () => {
    const p = ensureDailyQuests(createProfile('user:a', 'A'), day);
    expect(ensureDailyQuests(p, '2026-12-12').quests?.day).toBe('2026-12-12');
  });

  it('pays the first-clear reward of the hardest difficulty as the base, and more with upgrades', () => {
    const rookie: PlayerProfile = { ...createProfile('user:a', 'A'), difficultyCleared: { w: 3 } };
    const veteran: PlayerProfile = { ...rookie, upgrades: { houses: 20, lives: 20, laser: 20 } };
    expect(questScale(veteran)).toBeGreaterThan(questScale(rookie));
    const kill = (p: PlayerProfile) => generateDailyQuests(p, day).quests.find((q) => ['kill-any', 'kill-type', 'clear-levels'].includes(q.kind))!;
    expect(kill(rookie).gold).toBe(75);
    expect(kill(veteran).gold).toBeGreaterThan(75);
  });

  it('tracks progress and pays out once', () => {
    let p: PlayerProfile = { ...createProfile('user:a', 'A'), quests: { day, quests: [
      { id: 'q0', kind: 'kill-type', enemyType: 'drone', target: 2, progress: 0, gold: 40, exp: 40, claimed: false },
      { id: 'q1', kind: 'kill-boss', target: 1, progress: 0, gold: 60, exp: 60, claimed: false },
      { id: 'q2', kind: 'clear-difficulty', difficulty: 2, target: 1, progress: 0, gold: 60, exp: 60, claimed: false },
    ] } };
    p = recordQuestEvent(p, { kind: 'kill', enemyType: 'crawler' });
    p = recordQuestEvent(p, { kind: 'kill', enemyType: 'drone' });
    p = recordQuestEvent(p, { kind: 'kill', enemyType: 'drone' });
    p = recordQuestEvent(p, { kind: 'kill', enemyType: 'overlord' });
    p = recordQuestEvent(p, { kind: 'clear', difficulty: 1 });
    expect(p.quests!.quests.map((q) => q.progress)).toEqual([2, 1, 0]);
    expect(claimableQuests(p)).toBe(2);
    const paid = claimQuest(p, 'q0');
    expect(paid.gold).toBe(40);
    expect(playerExp(paid)).toBe(40);
    expect(claimQuest(paid, 'q0')).toBe(paid);
    expect(claimQuest(p, 'q2')).toBe(p);
  });
});
