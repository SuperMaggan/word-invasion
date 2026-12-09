import { ENEMY_EXP } from './battle';

export { ENEMY_EXP };
import { CLASSES } from './upgrades';
import type { PlayerProfile } from './types';

/** The level at which the player may choose a class. */
export const CLASS_UNLOCK_LEVEL = 4;

/** Experience needed to get from `level` to the next one. */
export function expToNext(level: number): number {
  return 7 + 3 * level * level;
}

export function playerExp(profile: PlayerProfile): number {
  return profile.exp ?? 0;
}

/** Level, experience into it and experience needed to reach the next level, for a total amount of experience. */
export function levelProgress(totalExp: number): { level: number; into: number; needed: number } {
  let level = 1;
  let left = Math.max(0, Math.floor(totalExp));
  while (left >= expToNext(level)) {
    left -= expToNext(level);
    level++;
  }
  return { level, into: left, needed: expToNext(level) };
}

export function playerLevel(profile: PlayerProfile): number {
  return levelProgress(playerExp(profile)).level;
}

/** Raises the profile to at least `level`, never lowering it. */
export function withMinLevel(profile: PlayerProfile, level: number): PlayerProfile {
  let needed = 0;
  for (let l = 1; l < level; l++) needed += expToNext(l);
  return playerExp(profile) >= needed ? profile : { ...profile, exp: needed };
}

export function addExp(profile: PlayerProfile, amount: number): PlayerProfile {
  return amount > 0 ? { ...profile, exp: playerExp(profile) + amount } : profile;
}

/** "N00b" until a class is chosen, then the class name. */
export function characterName(profile: PlayerProfile): string {
  return CLASSES.find((c) => c.id === profile.playerClass)?.name ?? 'N00b';
}

export function characterTitle(profile: PlayerProfile): string {
  return `${characterName(profile)} level ${playerLevel(profile)}`;
}
