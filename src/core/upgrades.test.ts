import { describe, expect, it } from 'vitest';
import { createProfile } from './game';
import { buyUpgrade, goldForKill, nextUpgradeCost, upgradeLevel, UPGRADES } from './upgrades';

const houses = UPGRADES.find((u) => u.id === 'houses')!;

describe('upgrades', () => {
  it('refinery adds 1 gold per level to kills', () => {
    const p = { ...createProfile('p', 'P'), upgrades: { refinery: 3 } };
    expect(goldForKill(p, 2)).toBe(5);
    expect(goldForKill(createProfile('p', 'P'), 2)).toBe(2);
  });

  it('first house level costs 10 and later levels cost more', () => {
    const costs = Array.from({ length: houses.maxLevel }, (_, l) => nextUpgradeCost(houses, l)!);
    expect(costs[0]).toBe(10);
    expect(costs.every((c, i) => i === 0 || c > costs[i - 1]!)).toBe(true);
    expect(nextUpgradeCost(houses, houses.maxLevel)).toBeNull();
  });

  it('spends gold on purchase and refuses when unaffordable or maxed', () => {
    const p = { ...createProfile('p', 'P'), gold: 12 };
    const bought = buyUpgrade(p, houses)!;
    expect(bought.gold).toBe(2);
    expect(upgradeLevel(bought, 'houses')).toBe(1);
    expect(p.gold).toBe(12);
    expect(buyUpgrade(bought, houses)).toBeNull();

    const maxed = { ...p, gold: 99999, upgrades: { houses: houses.maxLevel } };
    expect(buyUpgrade(maxed, houses)).toBeNull();
  });
});
