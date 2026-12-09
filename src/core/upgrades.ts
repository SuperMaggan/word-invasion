import type { ClassId, PlayerProfile } from './types';
import { spellCooldown, type HealerBuffLevels, type Spell } from './buffs';
import { STARTING_HEALTH } from './battle';
import { CLASS_UNLOCK_LEVEL, playerLevel } from './experience';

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
  /** Class upgrades only: tier in the class's tree (default 1). */
  tier?: number;
}

export const UPGRADE_SECTIONS: UpgradeSection[] = [
  { id: 'base', name: 'Base upgrade' },
  { id: 'classes', name: 'Classes' },
  { id: 'artifacts', name: 'Artifacts' },
  { id: 'pvp', name: 'PvP' },
];

export const MAX_ACTIVE_ARTIFACTS = 3;

export interface ArtifactDef {
  id: string;
  name: string;
  icon: string;
  description: string;
  /** Epic artifacts only drop from the raid boss and are shown in purple. */
  epic?: boolean;
  /** Common artifacts are weak, drop very rarely from any enemy and are shown in grey. */
  common?: boolean;
}

export const ARTIFACTS: ArtifactDef[] = [
  { id: 'clover', name: 'Four-leaf clover', icon: '🍀', description: '+1 life in every level.', common: true },
  { id: 'shiny-button', name: 'Shiny button', icon: '🔘', description: 'The factory produces 1 more gold each time.', common: true },
  { id: 'old-compass', name: 'Old compass', icon: '🧭', description: '+2% bank interest (needs a Bank).', common: true },
  { id: 'lucky-coin', name: 'Lucky coin', icon: '🪙', description: '+1 gold for every enemy destroyed.' },
  { id: 'heart-amulet', name: 'Heart amulet', icon: '❤️', description: '+2 lives in every level.' },
  { id: 'sharp-lens', name: 'Sharp lens', icon: '🔍', description: '+1 laser damage.' },
  { id: 'gear', name: 'Golden gear', icon: '⚙️', description: 'The factory produces 2 more gold each time.' },
  { id: 'piggy-bank', name: 'Piggy bank', icon: '🐷', description: '+5% bank interest (needs a Bank).' },
  { id: 'crown', name: 'Crown', icon: '👑', description: '+1 life and +1 gold per enemy.' },
  { id: 'void-core', name: 'Void core', icon: '🔮', description: '+3 laser damage.', epic: true },
  { id: 'phoenix-feather', name: 'Phoenix feather', icon: '🪶', description: '+5 lives in every level.', epic: true },
  { id: 'midas-touch', name: 'Midas touch', icon: '💎', description: '+3 gold for every enemy destroyed.', epic: true },
  { id: 'dragon-vault', name: 'Dragon vault', icon: '🐲', description: '+15% bank interest (needs a Bank).', epic: true },
];

/** Chance that a defeated boss drops an artifact. */
export const ARTIFACT_DROP_CHANCE = 0.2;
/** Chance that a defeated raid boss drops an epic artifact. */
export const EPIC_DROP_CHANCE = 0.2;
/** Chance that any defeated enemy drops a common artifact. */
export const COMMON_DROP_CHANCE = 0.001;

export type ArtifactTier = 'common' | 'boss' | 'epic';

export function hasArtifact(profile: PlayerProfile, id: string): boolean {
  return (profile.activeArtifacts ?? []).includes(id) && (profile.artifacts ?? []).includes(id);
}

const tierOf = (a: ArtifactDef): ArtifactTier => (a.epic ? 'epic' : a.common ? 'common' : 'boss');
const DROP_CHANCE: Record<ArtifactTier, number> = { common: COMMON_DROP_CHANCE, boss: ARTIFACT_DROP_CHANCE, epic: EPIC_DROP_CHANCE };

const percent = (chance: number): string => `${+(chance * 100).toFixed(2)}%`;

/** Where an artifact comes from and how likely each kill is to drop one of its tier (a missing one is picked at random). */
export function artifactSource(def: ArtifactDef): string {
  const tier = tierOf(def);
  const chance = percent(DROP_CHANCE[tier]);
  if (tier === 'epic') return `Epic: ${chance} chance each time you defeat a raid boss (difficulty 10 or 20).`;
  if (tier === 'common') return `Common: ${chance} chance each time any enemy is defeated.`;
  return `${chance} chance each time you defeat a boss.`;
}

/** A drop decided by the server for a co-op player: the tier that hit and a 0..1 value that picks among the artifacts still missing. */
export interface DropRoll {
  tier: ArtifactTier;
  pick: number;
}

/** Rolls every drop a co-op player earns: a chance per boss slain on a win, and a tiny one per kill of their own. */
export function rollCoopDropRolls(bosses: readonly string[], kills: number, rng: () => number): DropRoll[] {
  const rolls: DropRoll[] = [];
  const roll = (tier: ArtifactTier): void => {
    if (rng() < DROP_CHANCE[tier]) rolls.push({ tier, pick: rng() });
  };
  for (const boss of bosses) roll(boss === 'raid' ? 'epic' : 'boss');
  for (let i = 0; i < kills; i++) roll('common');
  return rolls;
}

/** Awards the artifact a roll picked among the ones of its tier the player doesn't own; null when they own them all. */
export function grantArtifact(profile: PlayerProfile, { tier, pick }: DropRoll): { profile: PlayerProfile; artifact: ArtifactDef } | null {
  const owned = profile.artifacts ?? [];
  const missing = ARTIFACTS.filter((a) => tierOf(a) === tier && !owned.includes(a.id));
  const artifact = missing[Math.min(missing.length - 1, Math.floor(pick * missing.length))];
  if (!artifact) return null;
  const active = profile.activeArtifacts ?? [];
  return {
    artifact,
    profile: {
      ...profile,
      artifacts: [...owned, artifact.id],
      activeArtifacts: active.length < MAX_ACTIVE_ARTIFACTS ? [...active, artifact.id] : active,
    },
  };
}

/** Maybe awards a random artifact of the tier the player doesn't own yet; it is equipped when a slot is free. */
export function dropArtifact(profile: PlayerProfile, rng: () => number, tier: ArtifactTier = 'boss'): { profile: PlayerProfile; artifact: ArtifactDef } | null {
  const owned = profile.artifacts ?? [];
  if (!ARTIFACTS.some((a) => tierOf(a) === tier && !owned.includes(a.id)) || rng() >= DROP_CHANCE[tier]) return null;
  return grantArtifact(profile, { tier, pick: rng() });
}

/** Equips or unequips an owned artifact; returns null when all slots are taken. */
export function toggleArtifact(profile: PlayerProfile, id: string): PlayerProfile | null {
  if (!(profile.artifacts ?? []).includes(id)) return null;
  const active = profile.activeArtifacts ?? [];
  if (active.includes(id)) return { ...profile, activeArtifacts: active.filter((a) => a !== id) };
  if (active.length >= MAX_ACTIVE_ARTIFACTS) return null;
  return { ...profile, activeArtifacts: [...active, id] };
}

export interface ClassDef {
  id: ClassId;
  name: string;
  icon: string;
  description: string;
  /** Id of the upgrade that only this class can buy. */
  upgradeId?: string;
  /** Further upgrades only this class can buy. */
  extraUpgradeIds?: string[];
}

/** The class that owns a class-only upgrade, if any. */
export function classOwning(upgradeId: string): ClassDef | undefined {
  return CLASSES.find((c) => c.upgradeId === upgradeId || c.extraUpgradeIds?.includes(upgradeId));
}

export const CLASS_COST = 100;

export const CLASSES: ClassDef[] = [
  {
    id: 'healer',
    name: 'Healer',
    icon: '✚',
    description: 'Cast spells by typing their words: a heal, and every buff you unlock. In co-op the words appear under your teammates; in solo and versus you cast on yourself.',
    upgradeId: 'healer-power',
    extraUpgradeIds: ['healer-swiftness', 'healer-empower', 'healer-bulk', 'healer-shield', 'healer-divine'],
  },
  {
    id: 'chronomancer',
    name: 'Chronomancer',
    icon: '⏱',
    description: 'A clock sometimes flies past with a word. Type it to freeze all enemies for 5 seconds.',
    upgradeId: 'chrono-power',
  },
  {
    id: 'tank',
    name: 'Tank',
    icon: '🛡',
    description: 'A shield appears on the field. Type its word and every enemy and projectile, even other players\u2019, comes for you.',
  },
  {
    id: 'mage',
    name: 'Mage',
    icon: '🧙',
    description: 'Your shots damage nearby enemies too. Upgrade Mage power to increase the blast radius.',
    upgradeId: 'mage-power',
  },
  {
    id: 'berserker',
    name: 'Berserker',
    icon: '🪓',
    description: 'Your shots sometimes crit for extra damage. Upgrade Crit chance and Crit damage.',
    upgradeId: 'crit-chance',
    extraUpgradeIds: ['crit-damage'],
  },
];

/** Returns the profile with the class chosen, or null if one is already chosen, the player is below the unlock level or gold is short. */
export function chooseClass(profile: PlayerProfile, classId: ClassId, free = false): PlayerProfile | null {
  if (profile.playerClass || (!free && profile.gold < CLASS_COST) || playerLevel(profile) < CLASS_UNLOCK_LEVEL) return null;
  return { ...profile, gold: free ? profile.gold : profile.gold - CLASS_COST, playerClass: classId };
}

/** Drops the current class for free and refunds its class points (its upgrades are reset). */
export function unlearnClass(profile: PlayerProfile): PlayerProfile {
  const { playerClass, ...rest } = profile;
  if (!playerClass) return profile;
  const upgrades = Object.fromEntries(Object.entries(rest.upgrades).filter(([id]) => !classOwning(id)));
  return { ...rest, upgrades };
}

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'missile-deck',
    sectionId: 'pvp',
    name: 'Missile deck',
    description: 'Needed to fire missiles at other players. Each level adds 1 missile damage, starting at 1.',
    maxLevel: 10,
    baseCost: 50,
    growth: 1.5,
  },
  {
    id: 'factory',
    sectionId: 'base',
    name: 'Factory',
    description: 'Each level produces 1 gold every 5 seconds while you defend.',
    maxLevel: 10,
    baseCost: 50,
    growth: 1.5,
  },
  {
    id: 'laser',
    sectionId: 'base',
    name: 'Laser beam',
    description: 'Each level adds 1 laser damage and gives the turret a new look.',
    maxLevel: 10,
    baseCost: 150,
    growth: 1.5,
  },
  {
    id: 'bank',
    sectionId: 'base',
    name: 'Bank',
    description: 'Pays a bonus on the gold you win in a round when you win it: 5%, then +5% per level (50% at level 10).',
    maxLevel: 10,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'healer-power',
    sectionId: 'classes',
    name: 'Healing power',
    description: 'Each level heals 1 more health per heal word.',
    maxLevel: 10,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'healer-swiftness',
    sectionId: 'classes',
    tier: 1,
    name: 'Heal swiftness',
    description: 'Each level shortens the heal cooldown by 1 second.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'healer-empower',
    sectionId: 'classes',
    tier: 2,
    name: 'Empower',
    description: 'Healed players deal 1 more damage per level for 15 seconds.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'healer-bulk',
    sectionId: 'classes',
    tier: 2,
    name: 'Bulk up',
    description: 'Healed players take 1 less damage per level for 15 seconds.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'healer-shield',
    sectionId: 'classes',
    tier: 3,
    name: 'Shield',
    description: 'Healed players get a shield that absorbs 2 damage per level and lasts 10 seconds per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'healer-divine',
    sectionId: 'classes',
    tier: 4,
    name: 'Divine protection',
    description: 'Healed players are immune to all damage for 5 seconds per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },  {
    id: 'chrono-power',
    sectionId: 'classes',
    name: 'Time freeze',
    description: 'Each level freezes time for 1 second longer.',
    maxLevel: 10,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-power',
    sectionId: 'classes',
    name: 'Mage power',
    description: 'Increases the radius of your area damage by 20.',
    maxLevel: 10,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'crit-chance',
    sectionId: 'classes',
    name: 'Crit chance',
    description: 'Each level adds 5% chance for a critical hit.',
    maxLevel: 10,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'crit-damage',
    sectionId: 'classes',
    tier: 2,
    name: 'Crit damage',
    description: 'Each level adds 10% to critical hit damage (200% to start).',
    maxLevel: 10,
    baseCost: 100,
    growth: 1.5,
  },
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
  return STARTING_HEALTH + upgradeLevel(profile, 'lives') + (hasArtifact(profile, 'heart-amulet') ? 2 : 0) + (hasArtifact(profile, 'clover') ? 1 : 0) + (hasArtifact(profile, 'crown') ? 1 : 0) + (hasArtifact(profile, 'phoenix-feather') ? 5 : 0);
}

/** Gold awarded for a kill: base reward plus 1 per refinery level, scaled by difficulty. */
export function goldForKill(profile: PlayerProfile, baseGold: number, goldMultiplier = 1): number {
  const bonus = (hasArtifact(profile, 'lucky-coin') ? 1 : 0) + (hasArtifact(profile, 'crown') ? 1 : 0) + (hasArtifact(profile, 'midas-touch') ? 3 : 0);
  return Math.round((baseGold + upgradeLevel(profile, 'refinery') + bonus) * goldMultiplier);
}

export function upgradeLevel(profile: PlayerProfile, upgradeId: string): number {
  return profile.upgrades[upgradeId] ?? 0;
}

/** Gold the factory produces every `FACTORY_SECONDS`. */
export const FACTORY_SECONDS = 5;
export function factoryGold(profile: PlayerProfile): number {
  const level = upgradeLevel(profile, 'factory');
  return level + (level > 0 ? (hasArtifact(profile, 'gear') ? 2 : 0) + (hasArtifact(profile, 'shiny-button') ? 1 : 0) : 0);
}

/** Laser damage per hit: 1 plus 1 per laser level. */
export function laserDamage(profile: PlayerProfile): number {
  return 1 + upgradeLevel(profile, 'laser') + (hasArtifact(profile, 'sharp-lens') ? 1 : 0) + (hasArtifact(profile, 'void-core') ? 3 : 0);
}

/** Share of the gold won in a round that the bank pays on top: 5% at bank level 1, +5% per level (50% at level 10). */
export function interestRate(bankLevel: number): number {
  return bankLevel <= 0 ? 0 : 0.05 * bankLevel;
}

export function interestOn(profile: PlayerProfile, goldWon: number): number {
  const bankLevel = upgradeLevel(profile, 'bank');
  const bonus = bankLevel > 0 ? (hasArtifact(profile, 'piggy-bank') ? 0.05 : 0) + (hasArtifact(profile, 'old-compass') ? 0.02 : 0) + (hasArtifact(profile, 'dragon-vault') ? 0.15 : 0) : 0;
  return Math.floor(goldWon * (interestRate(bankLevel) + bonus));
}

/** Health restored per heal word: 1 plus 1 per healing-power level. */
export function healAmount(level: number): number {
  return 1 + level;
}

/** Seconds enemies stay frozen: 5 plus 1 per time-freeze level. */
export function freezeSeconds(level: number): number {
  return 5 + level;
}

/** Mages deal area damage in a 50-unit radius, increased by 20 per Mage power level. */
export function mageAreaRadius(level: number): number {
  return 50 + Math.max(0, level) * 20;
}

/** Berserker crits: 5% chance per Crit chance level; a crit deals 200% damage plus 10% per Crit damage level (at least 1 extra). */
export function rollCrit(damage: number, chanceLevel: number, damageLevel: number, rng: () => number = Math.random): { damage: number; crit: boolean } {
  if (chanceLevel <= 0 || rng() >= chanceLevel * 0.05) return { damage, crit: false };
  return { damage: Math.max(damage + 1, Math.round(damage * (2 + 0.1 * damageLevel))), crit: true };
}

/** The loadout the server needs for a multiplayer match. */
export interface Loadout {
  wall: number;
  lives: number;
  houses: number;
  laser: number;
  /** Missile deck level; 0 means missiles can't be fired at other players. */
  missile: number;
  /** Ids of the equipped artifacts, shown on the player's wall. */
  artifacts?: string[];
  playerClass: ClassId | null;
  /** Level of the class's own upgrade. */
  classPower: number;
  /** Berserker only: level of Crit damage (classPower is Crit chance). */
  critDamage?: number;
  /** Healer only: levels of Empower, Bulk up, Shield and Divine protection. */
  healerBuffs?: HealerBuffLevels;
}

/** Ids of the artifacts that are both owned and equipped. */
export function equippedArtifacts(profile: PlayerProfile): string[] {
  return (profile.activeArtifacts ?? []).filter((id) => (profile.artifacts ?? []).includes(id)).slice(0, MAX_ACTIVE_ARTIFACTS);
}

const SPELL_OF_UPGRADE: Record<string, Spell> = { 'healer-power': 'heal', 'healer-empower': 'empower', 'healer-bulk': 'bulk', 'healer-shield': 'barrier', 'healer-divine': 'divine' };

/** Seconds before the spell an upgrade belongs to can be cast again, if it is a spell. */
export function upgradeCooldown(profile: PlayerProfile, upgradeId: string): number | null {
  const spell = SPELL_OF_UPGRADE[upgradeId];
  return spell ? spellCooldown(spell, loadoutOf(profile).healerBuffs ?? { empower: 0, bulk: 0, shield: 0, divine: 0, swiftness: upgradeLevel(profile, 'healer-swiftness') }) : null;
}

export function loadoutOf(profile: PlayerProfile): Loadout {
  const cls = profile.playerClass ?? null;
  return {
    wall: upgradeLevel(profile, 'wall'),
    lives: upgradeLevel(profile, 'lives'),
    houses: upgradeLevel(profile, 'houses'),
    laser: upgradeLevel(profile, 'laser'),
    missile: upgradeLevel(profile, 'missile-deck'),
    artifacts: equippedArtifacts(profile),
    playerClass: cls,
    classPower:
      cls === 'healer'
        ? upgradeLevel(profile, 'healer-power')
        : cls === 'chronomancer'
          ? upgradeLevel(profile, 'chrono-power')
          : cls === 'mage'
            ? upgradeLevel(profile, 'mage-power')
            : cls === 'berserker'
              ? upgradeLevel(profile, 'crit-chance')
              : 0,
    ...(cls === 'berserker' ? { critDamage: upgradeLevel(profile, 'crit-damage') } : {}),
    ...(cls === 'healer' ? { healerBuffs: { empower: upgradeLevel(profile, 'healer-empower'), bulk: upgradeLevel(profile, 'healer-bulk'), shield: upgradeLevel(profile, 'healer-shield'), divine: upgradeLevel(profile, 'healer-divine'), swiftness: upgradeLevel(profile, 'healer-swiftness') } } : {}),
  };
}

/** Gold needed for the next level, or null when the upgrade is maxed out. */
export function nextUpgradeCost(def: UpgradeDef, currentLevel: number): number | null {
  if (currentLevel >= def.maxLevel) return null;
  return Math.round(def.baseCost * def.growth ** currentLevel);
}

/** Returns the profile with the next level bought, or null if maxed or unaffordable. Class upgrades cost a class point instead of gold. */
export function buyUpgrade(profile: PlayerProfile, def: UpgradeDef, free = false): PlayerProfile | null {
  const owner = classOwning(def.id);
  if (owner && profile.playerClass !== owner.id) return null;
  const level = upgradeLevel(profile, def.id);
  const cost = nextUpgradeCost(def, level);
  if (cost === null) return null;
  if (owner) {
    if (classPointsAvailable(profile) < 1 || !tierUnlocked(profile, def)) return null;
    return { ...profile, upgrades: { ...profile.upgrades, [def.id]: level + 1 } };
  }
  if (!free && profile.gold < cost) return null;
  return {
    ...profile,
    gold: free ? profile.gold : profile.gold - cost,
    upgrades: { ...profile.upgrades, [def.id]: level + 1 },
  };
}

/** Points needed in one tier of a class to unlock the next tier. */
export const TIER_UNLOCK_POINTS = 5;

/** Every level after the first grants one class point. */
export function classPointsAvailable(profile: PlayerProfile): number {
  const spent = UPGRADES.filter((u) => classOwning(u.id)).reduce((sum, u) => sum + upgradeLevel(profile, u.id), 0);
  return Math.max(0, playerLevel(profile) - 1 - spent);
}

/** Points spent in one tier of a class's upgrade tree. */
export function tierPoints(profile: PlayerProfile, classId: ClassId, tier: number): number {
  return UPGRADES.filter((u) => classOwning(u.id)?.id === classId && (u.tier ?? 1) === tier).reduce((sum, u) => sum + upgradeLevel(profile, u.id), 0);
}

/** A tier below the first opens once the tier above it holds enough points. */
export function tierUnlocked(profile: PlayerProfile, def: UpgradeDef): boolean {
  const owner = classOwning(def.id);
  const tier = def.tier ?? 1;
  return !owner || tier <= 1 || tierPoints(profile, owner.id, tier - 1) >= TIER_UNLOCK_POINTS;
}

/** Share (0-100) of the upgrade levels available to this player that they have bought. */
export function upgradePercent(profile: PlayerProfile): number {
  const available = UPGRADES.filter((def) => {
    const owner = classOwning(def.id);
    return !owner || profile.playerClass === owner.id;
  });
  const max = available.reduce((sum, def) => sum + def.maxLevel, 0);
  const owned = available.reduce((sum, def) => sum + Math.min(upgradeLevel(profile, def.id), def.maxLevel), 0);
  return max === 0 ? 0 : Math.round((owned / max) * 100);
}
