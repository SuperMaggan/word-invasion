import { difficultySettings } from './difficulty';
import { ENEMY_DAMAGE, ENEMY_GOLD, ENEMY_LIVES, ENEMY_SPEED, isBoss, type EnemyType } from './battle';
import type { PlayerProfile } from './types';

export interface EnemyInfo {
  type: EnemyType;
  name: string;
  description: string;
  /** Hits needed to destroy it. */
  lives: number;
}

/** Bestiary order: regular enemies by first appearance, then the bosses and their missiles. */
export const ENEMY_INFO: EnemyInfo[] = [
  { type: 'scarab', name: 'Scarab', description: 'A sturdy beetle that scuttles straight for your wall.', lives: ENEMY_LIVES.scarab },
  { type: 'crawler', name: 'Crawler', description: 'Slow and tough, it keeps coming through a lot of hits.', lives: ENEMY_LIVES.crawler },
  { type: 'drone', name: 'Drone', description: 'A fast, fragile flyer. One hit is enough.', lives: ENEMY_LIVES.drone },
  { type: 'wasp', name: 'Wasp', description: 'The fastest enemy of all. Type quickly!', lives: ENEMY_LIVES.wasp },
  { type: 'wraith', name: 'Wraith', description: 'A ghostly shape that hits harder than it looks.', lives: ENEMY_LIVES.wraith },
  { type: 'golem', name: 'Golem', description: 'A slow stone giant that smashes the wall.', lives: ENEMY_LIVES.golem },
  { type: 'runner', name: 'Runner', description: 'Appears from difficulty 6. Blindingly fast and gone in one hit, if you type quicker than it runs. Comes in several colours.', lives: ENEMY_LIVES.runner },
  { type: 'carrier', name: 'Carrier', description: 'Appears from difficulty 7. A slow, armoured hauler that keeps releasing hatchlings while it marches. Shoot it early. Comes in several colours.', lives: ENEMY_LIVES.carrier },
  { type: 'hatchling', name: 'Hatchling', description: 'Released by carriers. Small and quick, and worth no gold, but its word still has to be typed.', lives: ENEMY_LIVES.hatchling },
  { type: 'boss', name: 'Hive Queen', description: 'Guards difficulties 4, 8 and 13, and appears at 20. Arrives last and fires missiles at your base.', lives: difficultySettings(4).bossLives },
  { type: 'overlord', name: 'Overlord', description: 'The giant scorpion at difficulties 9, 15, 17 and 20. Slow, huge and relentless.', lives: difficultySettings(9).bossLives },
  { type: 'raid', name: 'Raid Titan', description: 'The raid boss of difficulties 10 and 20. Marches on your base, rains missiles and deploys reinforcements. Nearly impossible alone, so bring friends. Drops epic artifacts.', lives: difficultySettings(10).bossLives },
  { type: 'wordcloud', name: 'Wordcloud of Doom', description: 'Guards difficulties 12, 18 and 20. A shield of words covers it: click the correctly spelled ones (a wrong click costs you 1 health) to bring the shield down, then type its word.', lives: difficultySettings(12).bossLives },
  { type: 'missile', name: 'Missile', description: 'Fired by bosses. Type its word to shoot it down before it lands.', lives: ENEMY_LIVES.missile },
];

export function enemyStats(info: EnemyInfo): { label: string; value: string }[] {
  return [
    { label: 'Hits to destroy', value: String(info.lives) },
    { label: 'Speed', value: String(ENEMY_SPEED[info.type]) },
    { label: 'Damage', value: isBoss(info.type) ? 'Instant defeat' : String(ENEMY_DAMAGE[info.type]) },
    { label: 'Gold', value: String(ENEMY_GOLD[info.type]) },
  ];
}

/** Returns the profile with the given enemy types recorded as seen, or the same profile if nothing is new. */
export function markEnemiesSeen(profile: PlayerProfile, types: Iterable<EnemyType>): PlayerProfile {
  const seen = profile.seenEnemies ?? [];
  const fresh = [...new Set(types)].filter((t) => !seen.includes(t));
  return fresh.length === 0 ? profile : { ...profile, seenEnemies: [...seen, ...fresh] };
}
