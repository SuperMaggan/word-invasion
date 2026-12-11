import { describe, expect, it } from 'vitest';
import { createProfile } from './game';
import { playerBaseLabel, selectAchievementTitle, updateAchievements } from './achievements';
import type { PlayerProfile } from './types';

describe('achievements and titles', () => {
  it('unlocks earned achievements and equips the first earned title', () => {
    const profile: PlayerProfile = {
      ...createProfile('p', 'Player'),
      stats: {
        words: {},
        levels: {
          level1: { plays: 1, wins: 1, kills: 12, misses: 0, wrongEntries: 0, seconds: 20 },
        },
      },
    };
    const next = updateAchievements(profile);
    expect(next.achievementIds).toEqual(['first-victory']);
    expect(next.selectedTitleId).toBe('first-victory');
    expect(updateAchievements(next)).toBe(next);
  });

  it('preserves selected unlocked titles and rejects locked titles', () => {
    const unlocked: PlayerProfile = { ...createProfile('p', 'Player'), achievementIds: ['first-victory', 'nightmare'], selectedTitleId: 'first-victory' };
    expect(selectAchievementTitle(unlocked, 'nightmare').selectedTitleId).toBe('nightmare');
    expect(selectAchievementTitle(unlocked, 'century')).toBe(unlocked);
    expect(selectAchievementTitle(unlocked, null)).not.toHaveProperty('selectedTitleId');
  });

  it('includes the selected title, class, and player name in the base label', () => {
    const profile: PlayerProfile = {
      ...createProfile('p', 'Player'),
      playerClass: 'tank',
      achievementIds: ['first-victory'],
      selectedTitleId: 'first-victory',
    };
    expect(playerBaseLabel(profile)).toBe('Defender · 🛡 Tank · Player');
  });
});
