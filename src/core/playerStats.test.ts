import { describe, expect, it } from 'vitest';
import { playerStats } from './playerStats';
import { createProfile } from './game';

const find = (profile: ReturnType<typeof createProfile>, label: string): string | undefined =>
  playerStats(profile)
    .flatMap((g) => g.rows)
    .find((r) => r.label === label)?.value;

describe('playerStats', () => {
  it('includes upgrades, class and artifacts in the numbers', () => {
    const base = createProfile('p', 'P');
    expect(find(base, 'Laser damage')).toBe('1');
    expect(find(base, 'Crit chance')).toBe('3%');

    const geared = {
      ...base,
      playerClass: 'berserker' as const,
      upgrades: { laser: 2, lives: 2, refinery: 3, 'crit-chance': 2, 'crit-damage': 5 },
      artifacts: ['sharp-lens', 'lucky-coin'],
      activeArtifacts: ['sharp-lens', 'lucky-coin'],
    };
    expect(find(geared, 'Laser damage')).toBe('4');
    expect(find(geared, 'Lives')).toBe('5');
    expect(find(geared, 'Bonus gold per kill')).toBe('+3.25');
    expect(find(geared, 'Crit chance')).toBe('15%');
    expect(find(geared, 'Crit damage')).toContain('300%');
  });

  it('adds crit artifacts to crit chance and crit damage', () => {
    const p = { ...createProfile('p', 'P'), artifacts: ['eagle-eye', 'dragon-fang'], activeArtifacts: ['eagle-eye', 'dragon-fang'] };
    expect(find(p, 'Crit chance')).toBe('13%');
    expect(find(p, 'Crit damage')).toContain('300%');
  });

  it('adds a section for the chosen class only', () => {
    const base = createProfile('p', 'P');
    expect(playerStats(base).map((g) => g.title)).not.toContain('Mage');
    expect(playerStats({ ...base, playerClass: 'mage' }).map((g) => g.title)).toContain('Mage');
  });
});
