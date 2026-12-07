import type { PlayerProfile } from './types';
import { STARTING_HEALTH } from './battle';

export interface UpgradeSection {
  id: string;
  name: string;
}

export interface UpgradeDef {
  id: string;
  sectionId: string;
  name: string;
  description: string;
  maxLevel: number;
  /** Cost of the first level; each further level costs `growth` times more. */
  baseCost: number;
  growth: number;
}

export const UPGRADE_SECTIONS: UpgradeSection[] = [{ id: 'base', name: 'Base upgrade' }];

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'houses',
    sectionId: 'base',
    name: 'Houses',
    description: 'Inhabitants yell out clues to incoming words.',
    maxLevel: 10,
    baseCost: 10,
    growth: 1.5,
  },
  {
    id: 'refinery',
    sectionId: 'base',
    name: 'Refinery',
    description: 'Each level gives 1 more gold per enemy.',
    maxLevel: 10,
    baseCost: 20,
    growth: 1.5,
  },
  {
    id: 'wall',
    sectionId: 'base',
    name: 'Wall',
    description: 'Each level reduces damage taken by 1 (never below 1).',
    maxLevel: 10,
    baseCost: 20,
    growth: 1.5,
  },
  {
    id: 'lives',
    sectionId: 'base',
    name: 'Lives',
    description: 'Each level gives the base 1 extra life.',
    maxLevel: 10,
    baseCost: 15,
    growth: 1.5,
  },
];

/** Starting lives for a battle: 3 plus 1 per Lives level. */
export function maxLives(profile: PlayerProfile): number {
  return STARTING_HEALTH + upgradeLevel(profile, 'lives');
}

/** Gold awarded for a kill: base reward plus 1 per refinery level, scaled by difficulty. */
export function goldForKill(profile: PlayerProfile, baseGold: number, goldMultiplier = 1): number {
  return Math.round((baseGold + upgradeLevel(profile, 'refinery')) * goldMultiplier);
}

export function upgradeLevel(profile: PlayerProfile, upgradeId: string): number {
  return profile.upgrades[upgradeId] ?? 0;
}

/** Gold needed for the next level, or null when the upgrade is maxed out. */
export function nextUpgradeCost(def: UpgradeDef, currentLevel: number): number | null {
  if (currentLevel >= def.maxLevel) return null;
  return Math.round(def.baseCost * def.growth ** currentLevel);
}

/** Returns the profile with the next level bought, or null if maxed or unaffordable. */
export function buyUpgrade(profile: PlayerProfile, def: UpgradeDef): PlayerProfile | null {
  const level = upgradeLevel(profile, def.id);
  const cost = nextUpgradeCost(def, level);
  if (cost === null || profile.gold < cost) return null;
  return {
    ...profile,
    gold: profile.gold - cost,
    upgrades: { ...profile.upgrades, [def.id]: level + 1 },
  };
}
