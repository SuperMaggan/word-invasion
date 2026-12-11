import type { PlayerProfile } from './types';
import { CLASSES, upgradePercent } from './upgrades';

export interface Achievement {
  id: string;
  name: string;
  description: string;
  title: string;
  unlocked: (profile: PlayerProfile) => boolean;
}

const wins = (profile: PlayerProfile) => Object.values(profile.stats?.levels ?? {}).reduce((total, level) => total + level.wins, 0);
const kills = (profile: PlayerProfile) => Object.values(profile.stats?.levels ?? {}).reduce((total, level) => total + level.kills, 0);

export const ACHIEVEMENTS: readonly Achievement[] = [
  {
    id: 'first-victory',
    name: 'First Victory',
    description: 'Win a level.',
    title: 'Defender',
    unlocked: (profile) => wins(profile) >= 1,
  },
  {
    id: 'veteran',
    name: 'Veteran',
    description: 'Win 10 levels.',
    title: 'Veteran',
    unlocked: (profile) => Object.values(profile.stats?.levels ?? {}).filter((level) => level.wins > 0).length >= 10,
  },
  {
    id: 'century',
    name: 'Century',
    description: 'Destroy 100 enemies.',
    title: 'Slayer',
    unlocked: (profile) => kills(profile) >= 100,
  },
  {
    id: 'nightmare',
    name: 'Nightmare Conqueror',
    description: 'Clear a level on difficulty 10 or higher.',
    title: 'Nightmare Conqueror',
    unlocked: (profile) => Math.max(0, ...Object.values(profile.difficultyCleared ?? {})) >= 10,
  },
  {
    id: 'relic-collector',
    name: 'Relic Collector',
    description: 'Collect 5 different artifacts.',
    title: 'Relic Keeper',
    unlocked: (profile) => (profile.artifacts?.length ?? 0) >= 5,
  },
  {
    id: 'master-builder',
    name: 'Master Builder',
    description: 'Purchase every available upgrade level.',
    title: 'Master Builder',
    unlocked: (profile) => upgradePercent(profile) >= 100,
  },
];

const byId = new Map(ACHIEVEMENTS.map((achievement) => [achievement.id, achievement]));

/** Unlocks achievements earned from the profile's latest game state and equips the first earned title by default. */
export function updateAchievements(profile: PlayerProfile): PlayerProfile {
  const earned = new Set((profile.achievementIds ?? []).filter((id) => byId.has(id)));
  for (const achievement of ACHIEVEMENTS) {
    if (achievement.unlocked(profile)) earned.add(achievement.id);
  }
  const achievementIds = ACHIEVEMENTS.filter((achievement) => earned.has(achievement.id)).map((achievement) => achievement.id);
  const selectedTitleId = profile.selectedTitleId && earned.has(profile.selectedTitleId)
    ? profile.selectedTitleId
    : achievementIds[0];
  if (
    achievementIds.length === (profile.achievementIds ?? []).length &&
    achievementIds.every((id, i) => id === profile.achievementIds![i]) &&
    selectedTitleId === profile.selectedTitleId
  ) return profile;
  const next = { ...profile, achievementIds };
  if (selectedTitleId) next.selectedTitleId = selectedTitleId;
  else delete next.selectedTitleId;
  return next;
}

export function selectAchievementTitle(profile: PlayerProfile, id: string | null): PlayerProfile {
  if (id !== null && !(profile.achievementIds ?? []).includes(id)) return profile;
  if (id === profile.selectedTitleId) return profile;
  if (id === null) {
    const { selectedTitleId: _selectedTitleId, ...withoutTitle } = profile;
    return withoutTitle;
  }
  return { ...profile, selectedTitleId: id };
}

export function selectedAchievementTitle(profile: PlayerProfile): Achievement | undefined {
  return ACHIEVEMENTS.find((achievement) => achievement.id === profile.selectedTitleId && (profile.achievementIds ?? []).includes(achievement.id));
}

export function playerBaseLabel(profile: PlayerProfile): string {
  const selectedTitle = selectedAchievementTitle(profile);
  const playerClass = CLASSES.find((classDef) => classDef.id === profile.playerClass);
  return [
    selectedTitle?.title,
    playerClass ? `${playerClass.icon} ${playerClass.name}` : undefined,
    profile.name,
  ].filter(Boolean).join(' · ');
}
