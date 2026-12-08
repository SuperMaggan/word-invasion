import { difficultySettings } from './difficulty';
import { ENEMY_DAMAGE, ENEMY_GOLD, ENEMY_LIVES, ENEMY_SPEED, type EnemyType } from './battle';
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
  { type: 'boss', name: 'Hive Queen', description: 'Guards difficulty 5. Arrives last and fires missiles at your base.', lives: difficultySettings(5).bossLives },
  { type: 'overlord', name: 'Overlord', description: 'The giant scorpion at difficulty 10. Slow, huge and relentless.', lives: difficultySettings(10).bossLives },
  { type: 'missile', name: 'Missile', description: 'Fired by bosses. Type its word to shoot it down before it lands.', lives: ENEMY_LIVES.missile },
];

export function enemyStats(info: EnemyInfo): { label: string; value: string }[] {
  return [
    { label: 'Hits to destroy', value: String(info.lives) },
    { label: 'Speed', value: String(ENEMY_SPEED[info.type]) },
    { label: 'Damage', value: String(ENEMY_DAMAGE[info.type]) },
    { label: 'Gold', value: String(ENEMY_GOLD[info.type]) },
  ];
}

/** Returns the profile with the given enemy types recorded as seen, or the same profile if nothing is new. */
export function markEnemiesSeen(profile: PlayerProfile, types: Iterable<EnemyType>): PlayerProfile {
  const seen = profile.seenEnemies ?? [];
  const fresh = [...new Set(types)].filter((t) => !seen.includes(t));
  return fresh.length === 0 ? profile : { ...profile, seenEnemies: [...seen, ...fresh] };
}
