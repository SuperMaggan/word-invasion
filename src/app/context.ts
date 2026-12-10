import { addGold, createProfile, unlockedDifficultyForProfile } from '../core/game';
import { MAX_DIFFICULTY } from '../core/difficulty';
import type { PlayerProfile } from '../core/types';
import { inDirection } from '../core/levelDirection';
import { createWorld } from '../core/world';
import { LocalStoragePlayerRepository } from '../storage/localStoragePlayerRepository';
import { WorldCatalog } from '../levels/worldCatalog';
import { httpServerUrl } from '../net/client';
import { ADMIN_NAME } from '../net/protocol';
import { AccountSyncRepository, readCredentials } from '../storage/accountSync';
import { SandboxRepository } from '../storage/sandboxRepository';
import { setGroundTheme } from '../ui/worldRenderer';

export const PLAYER_ID = 'local-player';
/** Owner id for the single player's class pickups. */
export const ME = 'me';
export { ADMIN_NAME };
export const DEV_KEY = 'word-invasion:dev';
/** The admin's Dev tickbox lets them play any difficulty. */
export function devMode(profile: PlayerProfile): boolean {
  return profile.id === `user:${ADMIN_NAME.toLowerCase()}` && window.localStorage.getItem(DEV_KEY) === '1';
}
export function playableDifficulty(profile: PlayerProfile): number {
  return devMode(profile) ? MAX_DIFFICULTY : unlockedDifficultyForProfile(profile);
}
export const LAST_USER_KEY = 'word-invasion:last-user';
export const SELECTED_WORLD_KEY = 'word-invasion:selected-world';
/** How far a tall or wide screen may stretch the battlefield beyond the square. */
export const MAX_FIELD_STRETCH = 2.2;
export const localRepo = new LocalStoragePlayerRepository(window.localStorage);
export const repo = new SandboxRepository(
  new AccountSyncRepository(localRepo, window.localStorage, httpServerUrl()),
  window.localStorage,
  (id) => id === `user:${ADMIN_NAME.toLowerCase()}` && window.localStorage.getItem(DEV_KEY) === '1',
);
export const levels = new WorldCatalog(httpServerUrl());
levels.adminCredentials = () => {
  const credentials = readCredentials(window.localStorage);
  return credentials && credentials.name.toLowerCase() === ADMIN_NAME.toLowerCase() ? credentials : null;
};
export const world = createWorld();
export const root = document.getElementById('app')!;
document.querySelector('#footer .version')!.textContent = __APP_VERSION__;
export const state = { selectedWorldId: window.localStorage.getItem(SELECTED_WORLD_KEY) ?? '' };
/** Difficulty picked per level on the week list; defaults to the highest unlocked. */
export const selectedDifficulty = new Map<string, number>();

export const GAME_SPEEDS = [1, 1.5, 2] as const;
const SPEED_KEY = 'word-invasion:speed';
/** The single-player game speed chosen before a level; remembered between levels. */
export function gameSpeed(): number {
  const saved = Number(window.localStorage.getItem(SPEED_KEY));
  return (GAME_SPEEDS as readonly number[]).includes(saved) ? saved : 1;
}
export function cycleGameSpeed(): number {
  const next = GAME_SPEEDS[(GAME_SPEEDS.indexOf(gameSpeed() as 1) + 1) % GAME_SPEEDS.length]!;
  window.localStorage.setItem(SPEED_KEY, String(next));
  return next;
}

export const CANVAS_HTML = '<canvas></canvas>';

/** Gives menus and the field the look of a world; no world means the default desert. */
export async function useWorldTheme(worldId?: string): Promise<void> {
  const theme = worldId ? (await levels.listWorlds()).find((w) => w.id === worldId)?.theme : undefined;
  const vars: Record<string, string | undefined> = {
    '--screen-inner': theme?.screen?.[0],
    '--screen-outer': theme?.screen?.[1],
    '--btn-top': theme?.button?.[0],
    '--btn-bottom': theme?.button?.[1],
    '--btn-border': theme?.button?.[2],
    '--frame': theme?.frame,
  };
  for (const [name, value] of Object.entries(vars)) {
    if (value) root.style.setProperty(name, value);
    else root.style.removeProperty(name);
  }
  setGroundTheme(theme);
}

export async function useLevelTheme(levelId?: string): Promise<void> {
  await useWorldTheme(levelId ? (await levels.get(levelId))?.worldId : undefined);
}

export const DIRECTION_KEY = 'word-invasion:reverse';
export const isReversed = (): boolean => window.localStorage.getItem(DIRECTION_KEY) === '1';

/** Loads a level in the translation direction the player has chosen. */
export async function getLevel(levelId: string) {
  const level = await levels.get(levelId);
  return level && inDirection(level, isReversed());
}

/** Dev shortcut (dev server only): open with `?gold=5000` (or just `?gold`, meaning 10000) to add that much gold on load. */
export function devGold(): number {
  if (!import.meta.env.DEV) return 0;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('gold')) return 0;
  const n = Number(params.get('gold'));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10000;
}

export async function loadPlayer(name: string | null): Promise<PlayerProfile> {
  const id = name ? `user:${name.toLowerCase()}` : PLAYER_ID;
  const profile = (await repo.load(id)) ?? createProfile(id, name ?? 'Player');
  const bonus = devGold();
  return bonus > 0 ? addGold(profile, bonus) : profile;
}

/** Adds gold given by the admin to the player's saved progress. */
export async function grantBonus(id: string, name: string, gold: number): Promise<void> {
  if (gold <= 0) return;
  const profile = (await localRepo.load(id)) ?? createProfile(id, name);
  await repo.save(addGold(profile, gold));
}
