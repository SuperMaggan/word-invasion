import type { ClassId, PlayerProfile } from './types';
import { PICKUP_DELAYS } from './abilities';
import { spellCooldown, type HealerBuffLevels, type Spell } from './buffs';
import { STARTING_HEALTH } from './battle';
import type { HarvesterLevels } from './harvester';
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
  /** Cost growth for upgrades beyond level 10. */
  lateGrowth?: number;
  /** Class upgrades only: tier in the class's tree (default 1). */
  tier?: number;
}

export const UPGRADE_SECTIONS: UpgradeSection[] = [
  { id: 'base', name: 'Base upgrade' },
  { id: 'harvester', name: 'Harvester' },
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
  focus: 'offense' | 'defense' | 'economy' | 'harvester' | 'control' | 'hybrid';
  /** Epic artifacts only drop from the raid boss and are shown in purple. */
  epic?: boolean;
  /** Mythic artifacts are raid-only, shown in gold, and only one may be equipped. */
  mythic?: boolean;
  /** Common artifacts drop very rarely from regular enemy kills and are shown in grey. */
  common?: boolean;
  /** Extra crit chance (0.05 = +5%). */
  critChance?: number;
  /** Extra crit damage as a share of the hit (0.5 = +50%). */
  critDamage?: number;
}

export const ARTIFACTS: ArtifactDef[] = [
  { id: 'clover', name: 'Four-leaf clover', icon: '🍀', description: '+1 life in every level.', focus: 'defense', common: true },
  { id: 'shiny-button', name: 'Shiny button', icon: '🔘', description: 'Factory produces +1 gold each payout; every fifth payout is doubled.', focus: 'economy', common: true },
  { id: 'old-compass', name: 'Old compass', icon: '🧭', description: '+2% bank interest. Each boss defeated adds +1% for this run, up to +5%. Requires a Bank.', focus: 'economy', common: true },
  { id: 'rabbit-foot', name: "Rabbit's foot", icon: '🐇', description: '+2% crit chance. A critical kill heals 1 life, at most once every 15 seconds.', focus: 'offense', common: true, critChance: 0.02 },
  { id: 'whetstone', name: 'Whetstone', icon: '🪨', description: '+20% crit damage.', focus: 'offense', common: true, critDamage: 0.2 },
  { id: 'lucky-coin', name: 'Lucky coin', icon: '🪙', description: '+1 gold for every enemy destroyed.', focus: 'economy' },
  { id: 'heart-amulet', name: 'Heart amulet', icon: '❤️', description: '+2 lives in every level.', focus: 'defense' },
  { id: 'sharp-lens', name: 'Sharp lens', icon: '🔍', description: '+1 laser damage. Every eighth correct answer chains 1 damage to another enemy.', focus: 'offense' },
  { id: 'gear', name: 'Golden gear', icon: '⚙️', description: 'Factory produces 2 more gold each payout.', focus: 'economy' },
  { id: 'piggy-bank', name: 'Piggy bank', icon: '🐷', description: '+5% bank interest. Requires a Bank.', focus: 'economy' },
  { id: 'crown', name: 'Crown', icon: '👑', description: '+1 life and +1 gold per enemy.', focus: 'hybrid' },
  { id: 'lucky-dice', name: 'Lucky dice', icon: '🎲', description: '+5% crit chance. Each non-crit shot adds +1% to the next shot, up to +10%; a crit resets the bonus.', focus: 'offense', critChance: 0.05 },
  { id: 'executioner-axe', name: "Executioner's axe", icon: '🪓', description: '+50% crit damage. Half of a critical kill’s overkill damage chains to another enemy.', focus: 'offense', critDamage: 0.5 },
  { id: 'echo-prism', name: 'Echo prism', icon: '🔷', description: 'Every sixth correct answer repeats half the shot damage against another enemy.', focus: 'offense' },
  { id: 'sandglass', name: 'Sandglass', icon: '⌛', description: 'Every 30 seconds, slows all enemies by 50% for 2 seconds.', focus: 'control' },
  { id: 'void-core', name: 'Void core', icon: '🔮', description: '+3 laser damage.', focus: 'offense', epic: true },
  { id: 'phoenix-feather', name: 'Phoenix feather', icon: '🪶', description: '+5 lives in every level.', focus: 'defense', epic: true },
  { id: 'midas-touch', name: 'Midas touch', icon: '💎', description: '+3 gold for every enemy destroyed.', focus: 'economy', epic: true },
  { id: 'dragon-vault', name: 'Dragon vault', icon: '🐲', description: '+15% bank interest. Requires a Bank.', focus: 'economy', epic: true },
  { id: 'eagle-eye', name: 'Eagle eye', icon: '🦅', description: '+10% crit chance.', focus: 'offense', epic: true, critChance: 0.1 },
  { id: 'dragon-fang', name: 'Dragon fang', icon: '🦷', description: '+100% crit damage.', focus: 'offense', epic: true, critDamage: 1 },
  { id: 'worm-ward', name: 'Worm ward', icon: '🪬', description: 'The first worm warning each level lasts 2 seconds longer.', focus: 'harvester', epic: true },
  { id: 'spice-ledger', name: 'Spice ledger', icon: '📒', description: 'Harvester deliveries pay 10% more.', focus: 'harvester', common: true },
  { id: 'scholars-seal', name: 'Scholar’s seal', icon: '📜', description: 'Five correct answers in a row grant +20% experience for 8 seconds; a miss resets the streak.', focus: 'hybrid', common: true },
  { id: 'phoenix-heart', name: 'Phoenix heart', icon: '❤️‍🔥', description: 'Once per level, a lethal hit leaves the base at 1 life and freezes enemies for 2 seconds.', focus: 'defense', mythic: true },
  { id: 'hourglass-dominion', name: 'Hourglass of dominion', icon: '⏳', description: 'Every ten correct answers freeze regular enemies for 2 seconds and slow bosses by 50%.', focus: 'control', mythic: true },
  { id: 'spice-sovereign', name: 'Spice sovereign', icon: '🌶️', description: 'Harvesters carry 50% more spice, earn +1 gold per unit, and pay 25% more per delivery. The delivery bonus does not stack with Spice ledger.', focus: 'harvester', mythic: true },
];

/** Chance that a defeated boss drops an artifact. */
export const ARTIFACT_DROP_CHANCE = 0.2;
/** Chance that a defeated raid boss drops an epic artifact. */
export const EPIC_DROP_CHANCE = 0.2;
/** Chance that a regular enemy drops a common artifact. */
export const COMMON_DROP_CHANCE = 0.001;
/** Chance for a raid boss to drop a mythic artifact. */
export const MYTHIC_DROP_CHANCE = 0.01;

export type ArtifactTier = 'common' | 'boss' | 'epic' | 'mythic';

export function normalizeActiveArtifacts(activeIds: readonly string[], ownedIds: readonly string[] = activeIds): string[] {
  const owned = new Set(ownedIds);
  const active: string[] = [];
  const seen = new Set<string>();
  let mythicEquipped = false;
  for (const id of activeIds) {
    const def = ARTIFACTS.find((artifact) => artifact.id === id);
    if (!def || !owned.has(id) || seen.has(id)) continue;
    seen.add(id);
    if (def.mythic) {
      if (mythicEquipped) continue;
      mythicEquipped = true;
    }
    active.push(id);
    if (active.length === MAX_ACTIVE_ARTIFACTS) break;
  }
  return active;
}

export function hasArtifact(profile: PlayerProfile, id: string): boolean {
  return equippedArtifacts(profile).includes(id);
}

export const artifactTier = (a: ArtifactDef): ArtifactTier => (a.mythic ? 'mythic' : a.epic ? 'epic' : a.common ? 'common' : 'boss');
const DROP_CHANCE: Record<ArtifactTier, number> = { common: COMMON_DROP_CHANCE, boss: ARTIFACT_DROP_CHANCE, epic: EPIC_DROP_CHANCE, mythic: MYTHIC_DROP_CHANCE };

const percent = (chance: number): string => `${+(chance * 100).toFixed(2)}%`;

/** Where an artifact comes from and how likely each kill is to drop one of its tier (a missing one is picked at random). */
export function artifactSource(def: ArtifactDef): string {
  const tier = artifactTier(def);
  const chance = percent(DROP_CHANCE[tier]);
  if (tier === 'mythic') return `Mythic: ${chance} chance each time you defeat a raid boss (difficulty 10 or 20). Only one mythic may be equipped.`;
  if (tier === 'epic') return `Epic: ${chance} chance each time you defeat a raid boss (difficulty 10 or 20).`;
  if (tier === 'common') return `Common: ${chance} chance each time you defeat a regular enemy.`;
  return `Boss: ${chance} chance each time you defeat a boss.`;
}

/** A drop decided by the server for a co-op player: the tier that hit and a 0..1 value that picks among the artifacts still missing. */
export interface DropRoll {
  tier: ArtifactTier;
  pick: number;
}

/** Rolls co-op drops: boss rolls once per defeated boss, plus a tiny roll per regular kill. */
export function rollCoopDropRolls(bosses: readonly string[], kills: number, rng: () => number): DropRoll[] {
  const rolls: DropRoll[] = [];
  const roll = (tier: ArtifactTier): void => {
    if (rng() < DROP_CHANCE[tier]) rolls.push({ tier, pick: rng() });
  };
  for (const boss of bosses) {
    if (boss === 'raid') {
      if (rng() < DROP_CHANCE.mythic) rolls.push({ tier: 'mythic', pick: rng() });
      else roll('epic');
    } else roll('boss');
  }
  for (let i = 0; i < Math.max(0, kills - bosses.length); i++) roll('common');
  return rolls;
}

/** Awards the artifact a roll picked among the ones of its tier the player doesn't own; null when they own them all. */
export function grantArtifact(profile: PlayerProfile, { tier, pick }: DropRoll): { profile: PlayerProfile; artifact: ArtifactDef } | null {
  const owned = profile.artifacts ?? [];
  const missing = ARTIFACTS.filter((a) => artifactTier(a) === tier && !owned.includes(a.id));
  const artifact = missing[Math.min(missing.length - 1, Math.floor(pick * missing.length))];
  if (!artifact) return null;
  const active = equippedArtifacts(profile);
  if (tier === 'mythic' && active.some((id) => ARTIFACTS.some((a) => a.id === id && a.mythic))) return {
    artifact,
    profile: { ...profile, artifacts: [...owned, artifact.id] },
  };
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
  if (!ARTIFACTS.some((a) => artifactTier(a) === tier && !owned.includes(a.id)) || rng() >= DROP_CHANCE[tier]) return null;
  return grantArtifact(profile, { tier, pick: rng() });
}

/** Equips or unequips an owned artifact; returns null when all slots are taken. */
export function toggleArtifact(profile: PlayerProfile, id: string): PlayerProfile | null {
  if (!(profile.artifacts ?? []).includes(id)) return null;
  const active = equippedArtifacts(profile);
  if (active.includes(id)) return { ...profile, activeArtifacts: active.filter((a) => a !== id) };
  if (active.length >= MAX_ACTIVE_ARTIFACTS) return null;
  const selected = ARTIFACTS.find((a) => a.id === id);
  if (selected?.mythic && active.some((activeId) => ARTIFACTS.some((a) => a.id === activeId && a.mythic))) return null;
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
export const UNLEARN_COST = 250;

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
    description: 'A clock sometimes flies past with a word. Type it to freeze all enemies. Later tiers slow, rewind, haste and hold enemies in stasis.',
    upgradeId: 'chrono-power',
    extraUpgradeIds: ['chrono-slow', 'chrono-rewind', 'chrono-bank', 'chrono-haste', 'chrono-stasis', 'chrono-warp'],
  },
  {
    id: 'tank',
    name: 'Tank',
    icon: '🛡',
    description: 'A shield appears on the field. Type its word and every enemy and projectile, even other players\u2019, comes for you. Later tiers add toughness, retaliation, stuns and a shockwave.',
    upgradeId: 'tank-power',
    extraUpgradeIds: ['tank-skin', 'tank-retaliate', 'tank-fortify', 'tank-bulwark', 'tank-bash', 'tank-rally', 'tank-unbreakable', 'tank-quake'],
  },
  {
    id: 'mage',
    name: 'Mage',
    icon: '🧙',
    description: 'Your shots damage nearby enemies too. Upgrade Mage power to increase the blast radius. Later tiers add chain lightning, area spells and meteors.',
    upgradeId: 'mage-power',
    extraUpgradeIds: ['mage-focus', 'mage-chain', 'mage-fireball', 'mage-nova', 'mage-surge', 'mage-missiles', 'mage-meteor', 'mage-overload', 'mage-echo'],
  },
  {
    id: 'berserker',
    name: 'Berserker',
    icon: '🪓',
    description: 'Your shots sometimes crit for extra damage. Later tiers add a Double swing word that hits two enemies, and Drain that heals you on kills.',
    upgradeId: 'crit-chance',
    extraUpgradeIds: ['crit-damage', 'double-swing', 'drain', 'berserk-rage', 'berserk-cleave', 'berserk-execute', 'berserk-rampage', 'berserk-last-stand', 'berserk-bloodbath'],
  },
];

/** Returns the profile with the class chosen, or null if one is already chosen, the player is below the unlock level or gold is short. */
export function chooseClass(profile: PlayerProfile, classId: ClassId, free = false): PlayerProfile | null {
  if (profile.playerClass || (!free && profile.gold < CLASS_COST) || playerLevel(profile) < CLASS_UNLOCK_LEVEL) return null;
  return { ...profile, gold: free ? profile.gold : profile.gold - CLASS_COST, playerClass: classId };
}

/** Drops the current class for UNLEARN_COST gold and refunds its class points (its upgrades are reset); null if gold is short. */
export function unlearnClass(profile: PlayerProfile, free = false): PlayerProfile | null {
  const { playerClass, ...rest } = profile;
  if (!playerClass || (!free && profile.gold < UNLEARN_COST)) return null;
  const upgrades = Object.fromEntries(Object.entries(rest.upgrades).filter(([id]) => !classOwning(id)));
  return { ...rest, gold: free ? rest.gold : rest.gold - UNLEARN_COST, upgrades };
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
    maxLevel: 20,
    baseCost: 50,
    growth: 1.5,
    lateGrowth: 2,
  },
  {
    id: 'laser',
    sectionId: 'base',
    name: 'Laser beam',
    description: 'Each level adds 1 laser damage and gives the turret a new look.',
    maxLevel: 20,
    baseCost: 150,
    growth: 1.5,
    lateGrowth: 2,
  },
  {
    id: 'bank',
    sectionId: 'base',
    name: 'Bank',
    description: 'Pays a bonus on the gold you win in a round when you win it: 5%, then +5% per level (100% at level 20).',
    maxLevel: 20,
    baseCost: 100,
    growth: 1.5,
    lateGrowth: 2,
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
    tier: 1,
    name: 'Time freeze',
    description: 'Freezes time for 5 seconds, plus 1 second per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'chrono-slow',
    sectionId: 'classes',
    tier: 2,
    name: 'Slow field',
    description: 'Passive: after a freeze ends, enemies move 10% slower per level for 5 seconds.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'chrono-rewind',
    sectionId: 'classes',
    tier: 2,
    name: 'Rewind',
    description: 'A rewind word appears now and then. Type it to push every enemy 50 units back per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'chrono-bank',
    sectionId: 'classes',
    tier: 3,
    name: 'Time bank',
    description: 'Passive: every kill adds 0.2 seconds per level to your next freeze (up to 10 seconds).',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'chrono-haste',
    sectionId: 'classes',
    tier: 3,
    name: 'Haste',
    description: 'A haste word appears now and then. Type it for extra laser damage for 8 seconds: +1, and +1 more every two levels.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'chrono-stasis',
    sectionId: 'classes',
    tier: 4,
    name: 'Stasis',
    description: 'A rare stasis word appears. Type it to hold the boss, or else the sturdiest enemy, in place for 4 seconds plus 4 per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'chrono-warp',
    sectionId: 'classes',
    tier: 4,
    name: 'Time warp',
    description: 'Passive: after a freeze ends, no new enemies spawn for 2 seconds per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },  {
    id: 'berserk-rage',
    sectionId: 'classes',
    tier: 2,
    name: 'Blood rage',
    description: 'Passive: every kill in a row adds 1% crit chance per level, up to 5 kills. The streak ends when you type a wrong word or take damage.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'berserk-cleave',
    sectionId: 'classes',
    tier: 2,
    name: 'Cleave',
    description: 'Passive: each shot has a 10% chance per level to also hit the nearest other enemy for 1 damage.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'berserk-execute',
    sectionId: 'classes',
    tier: 3,
    name: 'Execute',
    description: 'Passive: a hit on a regular enemy with 25% health or less (plus 5% per level after the first) kills it outright. Bosses are immune.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'berserk-rampage',
    sectionId: 'classes',
    tier: 3,
    name: 'Rampage',
    description: 'A rampage word appears now and then. Type it and your next 3 shots (plus 1 per level) are guaranteed crits.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'berserk-last-stand',
    sectionId: 'classes',
    tier: 4,
    name: 'Last stand',
    description: 'Passive: with only 1 health left your damage is 20% higher per level, and your crits heal you for 1.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'berserk-bloodbath',
    sectionId: 'classes',
    tier: 4,
    name: 'Bloodbath',
    description: 'A rare bloodbath word appears. Type it to kill every regular enemy with 1 or 2 health left.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },  {
    id: 'tank-power',
    sectionId: 'classes',
    tier: 1,
    name: 'Taunt duration',
    description: 'The shield taunt lasts 8 seconds, plus 1 second per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-skin',
    sectionId: 'classes',
    tier: 1,
    name: 'Thick skin',
    description: 'Each level adds 1 maximum health.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-retaliate',
    sectionId: 'classes',
    tier: 2,
    name: 'Retaliation',
    description: 'Passive: each time an enemy hits your base there is a 10% chance per level that the 2 nearest enemies take 1 damage.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-fortify',
    sectionId: 'classes',
    tier: 2,
    name: 'Fortify',
    description: 'A fortify word appears now and then. Type it for a barrier that absorbs the next hits (1 plus 1 per level) for 30 seconds.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-bulwark',
    sectionId: 'classes',
    tier: 3,
    name: 'Bulwark',
    description: 'Passive: while taunting, each hit has a 10% chance per level to be blocked completely.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-bash',
    sectionId: 'classes',
    tier: 3,
    name: 'Shield bash',
    description: 'A bash word appears now and then. Type it to stun every enemy near your base for 2 seconds, plus 0.5 per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-rally',
    sectionId: 'classes',
    tier: 4,
    name: 'Rally',
    description: 'Co-op: typing the shield word also gives your teammates a barrier that absorbs 1 hit per level for 10 seconds.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-unbreakable',
    sectionId: 'classes',
    tier: 4,
    name: 'Unbreakable',
    description: 'Passive: once per battle a lethal hit leaves you on 1 health per level instead. Bosses still defeat you.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'tank-quake',
    sectionId: 'classes',
    tier: 4,
    name: 'Earthquake',
    description: 'A rare earthquake word appears. Type it to deal 1 damage to every regular enemy and push them all back, farther per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-focus',
    sectionId: 'classes',
    tier: 1,
    name: 'Arcane focus',
    description: 'The splash around your target does extra damage: +1 at levels 1-2, +2 at levels 3-4, +3 at level 5.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-chain',
    sectionId: 'classes',
    tier: 2,
    name: 'Chain lightning',
    description: 'Passive: each kill has a 10% chance per level to arc to the nearest enemy for 1 damage.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-fireball',
    sectionId: 'classes',
    tier: 2,
    name: 'Fireball',
    description: 'A fireball word appears now and then. Type it to scorch every enemy near your base: 1 damage, plus 1 per two levels.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-nova',
    sectionId: 'classes',
    tier: 3,
    name: 'Frost nova',
    description: 'A nova word appears now and then. Type it to slow every enemy by half for 3 seconds, plus 1 per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-surge',
    sectionId: 'classes',
    tier: 3,
    name: 'Mana surge',
    description: 'Passive: after 5 kills in a row your next shot (and its splash) gets +1 damage per level. A wrong word or a hit on your base ends the streak.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-missiles',
    sectionId: 'classes',
    tier: 3,
    name: 'Arcane missiles',
    description: 'A missiles word appears now and then. Type it to fire bolts at the weakest enemies: 2 bolts, plus 1 per level, 1 damage each.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-meteor',
    sectionId: 'classes',
    tier: 4,
    name: 'Meteor',
    description: 'A rare meteor word appears. Type it to drop a meteor on the toughest enemy, damaging everything around it for 3 plus 1 per level. It hurts bosses too.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-overload',
    sectionId: 'classes',
    tier: 4,
    name: 'Overload',
    description: 'Passive: each kill has a 20% chance per level to explode, hitting every enemy within your blast radius for 1 damage.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'mage-echo',
    sectionId: 'classes',
    tier: 4,
    name: 'Spell echo',
    description: 'Passive: each spell word you type has a 10% chance per level to be cast a second time for free.',
    maxLevel: 5,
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
    tier: 1,
    name: 'Crit chance',
    description: 'Each level adds 6% chance for a critical hit (everyone starts at 3%).',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'crit-damage',
    sectionId: 'classes',
    tier: 1,
    name: 'Crit damage',
    description: 'Each level adds 20% to critical hit damage (200% to start).',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'double-swing',
    sectionId: 'classes',
    tier: 2,
    name: 'Double swing',
    description: 'A whirlwind word appears now and then. Type it to hit two random enemies for normal damage; each level after the first adds 20% damage.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'drain',
    sectionId: 'classes',
    tier: 3,
    name: 'Drain',
    description: 'Passive: every kill gives you back 5% of the enemy\u2019s health as life, plus 5% per level.',
    maxLevel: 5,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'houses',
    sectionId: 'base',
    name: 'Houses',
    description: 'Each level adds a house (up to 10) whose inhabitants yell out clues to incoming words. Higher levels reveal more of each word\'s first letters, about 1/12 of the word per level.',
    maxLevel: 10,
    baseCost: 10,
    growth: 1.5,
  },
  {
    id: 'refinery',
    sectionId: 'base',
    name: 'Refinery',
    description: 'Each level gives 0.75 more gold per enemy.',
    maxLevel: 20,
    baseCost: 20,
    growth: 1.5,
    lateGrowth: 2,
  },
  {
    id: 'wall',
    sectionId: 'base',
    name: 'Wall',
    description: 'Each level reduces damage taken by 1 (never below 1).',
    maxLevel: 20,
    baseCost: 20,
    growth: 1.5,
    lateGrowth: 2,
  },
  {
    id: 'lives',
    sectionId: 'base',
    name: 'Lives',
    description: 'Each level gives the base 1 extra life.',
    maxLevel: 20,
    baseCost: 15,
    growth: 1.5,
    lateGrowth: 2,
  },
  {
    id: 'harvester-count',
    sectionId: 'harvester',
    name: 'Harvesters',
    description: 'Each level sends one more harvester to the spice field (up to 3). Enemies nearer to a harvester than to your base go for it; if one falls, type its word to send another.',
    maxLevel: 3,
    baseCost: 1500,
    growth: 2,
  },
  {
    id: 'harvester-gold',
    sectionId: 'harvester',
    name: 'Spice price',
    description: 'Each level pays 1 more gold per unit of spice.',
    maxLevel: 10,
    baseCost: 200,
    growth: 1.5,
  },
  {
    id: 'harvester-life',
    sectionId: 'harvester',
    name: 'Harvester armour',
    description: 'Each level gives every harvester 1 extra life.',
    maxLevel: 10,
    baseCost: 150,
    growth: 1.5,
  },
  {
    id: 'harvester-capacity',
    sectionId: 'harvester',
    name: 'Spice hopper',
    description: 'Each level lets every harvester carry 2 more spice.',
    maxLevel: 10,
    baseCost: 200,
    growth: 1.5,
  },
  {
    id: 'harvester-heal',
    sectionId: 'harvester',
    name: 'Repair crew',
    description: 'Each level heals a harvester 1 life for every 5 spice it brings back.',
    maxLevel: 10,
    baseCost: 100,
    growth: 1.5,
  },
  {
    id: 'harvester-turret-damage',
    sectionId: 'harvester',
    name: 'Turret',
    description: 'Mounts a turret on every harvester. Each level adds 1 damage per shot.',
    maxLevel: 10,
    baseCost: 300,
    growth: 1.5,
  },
  {
    id: 'harvester-turret-speed',
    sectionId: 'harvester',
    name: 'Turret speed',
    description: 'Each level makes the harvester turret fire faster. Needs the Turret.',
    maxLevel: 10,
    baseCost: 250,
    growth: 1.5,
  },
  {
    id: 'harvester-turret-radius',
    sectionId: 'harvester',
    name: 'Turret range',
    description: 'Each level adds range to the harvester turret. Needs the Turret.',
    maxLevel: 10,
    baseCost: 200,
    growth: 1.5,
  },
];

/** The player's harvester upgrade levels. */
export function harvesterLevelsOf(profile: PlayerProfile): HarvesterLevels {
  return {
    count: upgradeLevel(profile, 'harvester-count'),
    gold: upgradeLevel(profile, 'harvester-gold'),
    life: upgradeLevel(profile, 'harvester-life'),
    capacity: upgradeLevel(profile, 'harvester-capacity'),
    heal: upgradeLevel(profile, 'harvester-heal'),
    turretDamage: upgradeLevel(profile, 'harvester-turret-damage'),
    turretSpeed: upgradeLevel(profile, 'harvester-turret-speed'),
    turretRadius: upgradeLevel(profile, 'harvester-turret-radius'),
    ...(hasArtifact(profile, 'spice-sovereign') ? { capacityBonus: 0.5, goldBonus: 1 } : {}),
  };
}

/** Starting lives for a battle: 3 plus 1 per Lives level. */
export function maxLives(profile: PlayerProfile): number {
  return STARTING_HEALTH + upgradeLevel(profile, 'lives') + (profile.playerClass === 'tank' ? upgradeLevel(profile, 'tank-skin') : 0) + (hasArtifact(profile, 'heart-amulet') ? 2 : 0) + (hasArtifact(profile, 'clover') ? 1 : 0) + (hasArtifact(profile, 'crown') ? 1 : 0) + (hasArtifact(profile, 'phoenix-feather') ? 5 : 0);
}

/** Gold awarded for a kill: base reward plus 0.75 per refinery level, scaled by difficulty. */
export const REFINERY_GOLD_PER_LEVEL = 0.75;

/** Flat gold added to every kill from the refinery and artifacts. */
export function killGoldBonus(profile: PlayerProfile): number {
  return (hasArtifact(profile, 'lucky-coin') ? 1 : 0) + (hasArtifact(profile, 'crown') ? 1 : 0) + (hasArtifact(profile, 'midas-touch') ? 3 : 0) + upgradeLevel(profile, 'refinery') * REFINERY_GOLD_PER_LEVEL;
}

export function goldForKill(profile: PlayerProfile, baseGold: number, goldMultiplier = 1): number {
  return Math.round((baseGold + killGoldBonus(profile)) * goldMultiplier);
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

/** Share of the gold won in a round that the bank pays on top: 5% at bank level 1, +5% per level (100% at level 20). */
export function interestRate(bankLevel: number): number {
  return bankLevel <= 0 ? 0 : 0.05 * bankLevel;
}

export function interestOn(profile: PlayerProfile, goldWon: number, bossesDefeated = 0): number {
  const bankLevel = upgradeLevel(profile, 'bank');
  const compassBonus = hasArtifact(profile, 'old-compass') ? 0.02 + Math.min(5, Math.max(0, bossesDefeated)) * 0.01 : 0;
  const bonus = bankLevel > 0 ? (hasArtifact(profile, 'piggy-bank') ? 0.05 : 0) + compassBonus + (hasArtifact(profile, 'dragon-vault') ? 0.15 : 0) : 0;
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

/** Every player crits with this chance; Berserker Crit chance levels add 6% each. */
export const BASE_CRIT_CHANCE = 0.03;

/** Crits: 3% base chance plus 6% per Berserker Crit chance level; a crit deals 200% damage plus 20% per Crit damage level (at least 1 extra). Artifacts add flat crit chance and crit damage (as a share of the damage, e.g. 0.5 = +50%). */
export function rollCrit(damage: number, chanceLevel: number, damageLevel: number, rng: () => number = Math.random, bonusChance = 0, force = false, bonusDamage = 0): { damage: number; crit: boolean } {
  if (!force && rng() >= BASE_CRIT_CHANCE + Math.max(0, chanceLevel) * 0.06 + bonusChance) return { damage, crit: false };
  return { damage: Math.max(damage + 1, Math.round(damage * (2 + 0.2 * damageLevel + bonusDamage))), crit: true };
}

/** The crit chance and crit damage the given equipped artifacts add. */
export interface CritGear {
  chance: number;
  damage: number;
}

export const NO_CRIT_GEAR: CritGear = { chance: 0, damage: 0 };

export function critGearOf(artifactIds: readonly string[] | undefined): CritGear {
  const defs = (artifactIds ?? []).slice(0, MAX_ACTIVE_ARTIFACTS).flatMap((id) => ARTIFACTS.find((a) => a.id === id) ?? []);
  return { chance: defs.reduce((sum, a) => sum + (a.critChance ?? 0), 0), damage: defs.reduce((sum, a) => sum + (a.critDamage ?? 0), 0) };
}

export function luckyDiceChance(artifactIds: readonly string[] | undefined, nonCritShots: number): number {
  return (artifactIds ?? []).includes('lucky-dice') ? Math.min(0.1, Math.max(0, nonCritShots) * 0.01) : 0;
}

export function factoryPayout(profile: PlayerProfile, payoutNumber: number): number {
  const payout = factoryGold(profile);
  return payout > 0 && hasArtifact(profile, 'shiny-button') && payoutNumber > 0 && payoutNumber % 5 === 0 ? payout * 2 : payout;
}

export function spiceDeliveryMultiplier(profile: PlayerProfile): number {
  return hasArtifact(profile, 'spice-sovereign') ? 1.25 : hasArtifact(profile, 'spice-ledger') ? 1.1 : 1;
}

/** Levels (0-5) of the Chronomancer's tier 2-4 upgrades. */
export interface ChronoLevels {
  slow: number;
  rewind: number;
  bank: number;
  haste: number;
  stasis: number;
  warp: number;
}

export const rewindDistance = (level: number): number => 50 * level;
export const stasisSeconds = (level: number): number => 4 + 4 * level;
export const slowAmount = (level: number): number => 0.1 * level;
export const warpSeconds = (level: number): number => 2 * level;
export const MAX_TIME_BANK = 10;

/** Levels (0-5) of the Berserker's tier 2-4 upgrades. */
export interface BerserkLevels {
  rage: number;
  cleave: number;
  execute: number;
  rampage: number;
  lastStand: number;
  bloodbath: number;
}

/** A berserker's running state: the kills in a row (Blood rage) and the guaranteed crits left (Rampage). */
export interface Fury {
  streak: number;
  rampage: number;
}

export const NO_FURY: Fury = { streak: 0, rampage: 0 };
export const RAGE_MAX_KILLS = 5;
export const rageBonus = (level: number, streak: number): number => Math.min(streak, RAGE_MAX_KILLS) * level * 0.01;
export const cleaveChance = (level: number): number => 0.1 * level;
export const executeThreshold = (level: number): number => (level > 0 ? 0.2 + 0.05 * level : 0);
export const rampageShots = (level: number): number => 3 + level;
export const lastStandMultiplier = (level: number, health: number): number => (level > 0 && health <= 1 ? 1 + 0.2 * level : 1);

/** Everything a berserker's shot needs: the damage (Last stand, crits), whether it crit, the Execute threshold, and the new state. `heal` is what Last stand gives back. */
export function planShot(levels: BerserkLevels | undefined, fury: Fury, health: number, damage: number, chanceLevel: number, damageLevel: number, rng: () => number = Math.random, gear: CritGear = NO_CRIT_GEAR): { damage: number; crit: boolean; execute: number; fury: Fury; heal: number } {
  const boosted = Math.max(damage, Math.round(damage * lastStandMultiplier(levels?.lastStand ?? 0, health)));
  const force = fury.rampage > 0;
  const roll = rollCrit(boosted, chanceLevel, damageLevel, rng, rageBonus(levels?.rage ?? 0, fury.streak) + gear.chance, force, gear.damage);
  return {
    damage: roll.damage,
    crit: roll.crit,
    execute: executeThreshold(levels?.execute ?? 0),
    fury: force ? { ...fury, rampage: fury.rampage - 1 } : fury,
    heal: roll.crit && (levels?.lastStand ?? 0) > 0 && health <= 1 ? 1 : 0,
  };
}

/** Damage of the whirlwind: normal damage at level 1, 20% more per level after that. */
export function swingDamage(damage: number, level: number): number {
  return Math.max(1, Math.round(damage * (1 + 0.2 * Math.max(0, level - 1))));
}

/** Drain heals 5% of a killed enemy's health per level; the fraction is carried over until it adds up to a whole point. */
export function drainHeal(carry: number, enemyHealth: number, level: number): { heal: number; carry: number } {
  const total = carry + enemyHealth * 0.05 * Math.max(0, level);
  const heal = Math.floor(total + 1e-9);
  return { heal, carry: Math.max(0, total - heal) };
}

/** Levels (0-5) of the Tank's upgrades; Taunt duration is the loadout's classPower. */
export interface TankLevels {
  skin: number;
  retaliate: number;
  fortify: number;
  bulwark: number;
  bash: number;
  rally: number;
  unbreakable: number;
  quake: number;
}

export const tauntSeconds = (level: number): number => 8 + Math.max(0, level);
export const retaliateChance = (level: number): number => 0.1 * level;
export const FORTIFY_SECONDS = 30;
export const fortifyCharges = (level: number): number => 1 + level;
export const bulwarkChance = (level: number): number => 0.1 * level;
export const bashSeconds = (level: number): number => 2 + 0.5 * level;
export const BASH_RADIUS = 300;
export const RALLY_SECONDS = 10;
export const quakeDistance = (level: number): number => 60 + 40 * level;

/** Levels (0-5) of the Mage's upgrades; Mage power is the loadout's classPower. */
export interface MageLevels {
  focus: number;
  chain: number;
  fireball: number;
  nova: number;
  surge: number;
  missiles: number;
  meteor: number;
  overload: number;
  echo: number;
}

export const focusBonus = (level: number): number => Math.ceil(Math.max(0, level) / 2);
export const chainChance = (level: number): number => 0.1 * level;
export const FIREBALL_RADIUS = 400;
export const fireballDamage = (level: number): number => 1 + Math.floor(level / 2);
export const novaSeconds = (level: number): number => 3 + level;
export const NOVA_SLOW = 0.5;
export const SURGE_KILLS = 5;
export const surgeBonus = (level: number, streak: number): number => (level > 0 && streak >= SURGE_KILLS ? level : 0);
export const missileBolts = (level: number): number => 2 + level;
export const meteorDamage = (level: number): number => 3 + level;
export const METEOR_RADIUS = 260;
export const overloadChance = (level: number): number => 0.2 * level;
export const echoChance = (level: number): number => 0.1 * level;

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
  /** Berserker only: levels of Double swing and Drain. */
  doubleSwing?: number;
  drain?: number;
  /** Berserker only: levels of the tier 2-4 upgrades. */
  berserk?: BerserkLevels;
  /** Chronomancer only: levels of the tier 2-4 upgrades (classPower is Time freeze). */
  chrono?: ChronoLevels;
  /** Tank only: levels of the tier 1-4 upgrades (classPower is Taunt duration). */
  tank?: TankLevels;
  /** Mage only: levels of the tier 1-4 upgrades (classPower is Mage power). */
  mage?: MageLevels;
  /** Healer only: levels of Empower, Bulk up, Shield and Divine protection. */
  healerBuffs?: HealerBuffLevels;
}

/** Ids of the artifacts that are both owned and equipped. */
export function equippedArtifacts(profile: PlayerProfile): string[] {
  return normalizeActiveArtifacts(profile.activeArtifacts ?? [], profile.artifacts ?? []);
}

const SPELL_OF_UPGRADE: Record<string, Spell> = { 'healer-power': 'heal', 'healer-empower': 'empower', 'healer-bulk': 'bulk', 'healer-shield': 'barrier', 'healer-divine': 'divine' };

/** Seconds before the spell an upgrade belongs to can be cast again, if it is a spell. */
export function upgradeCooldown(profile: PlayerProfile, upgradeId: string): number | string | null {
  const delay = PICKUP_DELAYS[({ 'double-swing': 'whirlwind', 'chrono-rewind': 'rewind', 'chrono-haste': 'haste', 'chrono-stasis': 'stasis', 'berserk-rampage': 'rampage', 'berserk-bloodbath': 'bloodbath', 'tank-fortify': 'fortify', 'tank-bash': 'bash', 'tank-quake': 'quake', 'mage-fireball': 'fireball', 'mage-nova': 'nova', 'mage-missiles': 'missiles', 'mage-meteor': 'meteor' } as Record<string, string>)[upgradeId] ?? ''];
  if (delay) return `${delay[0]}–${delay[1]}`;
  const spell = SPELL_OF_UPGRADE[upgradeId];
  return spell ? spellCooldown(spell, loadoutOf(profile).healerBuffs ?? { empower: 0, bulk: 0, shield: 0, divine: 0, swiftness: upgradeLevel(profile, 'healer-swiftness') }) : null;
}

export function berserkLevelsOf(profile: PlayerProfile): BerserkLevels {
  return { rage: upgradeLevel(profile, 'berserk-rage'), cleave: upgradeLevel(profile, 'berserk-cleave'), execute: upgradeLevel(profile, 'berserk-execute'), rampage: upgradeLevel(profile, 'berserk-rampage'), lastStand: upgradeLevel(profile, 'berserk-last-stand'), bloodbath: upgradeLevel(profile, 'berserk-bloodbath') };
}

export function tankLevelsOf(profile: PlayerProfile): TankLevels {
  return { skin: upgradeLevel(profile, 'tank-skin'), retaliate: upgradeLevel(profile, 'tank-retaliate'), fortify: upgradeLevel(profile, 'tank-fortify'), bulwark: upgradeLevel(profile, 'tank-bulwark'), bash: upgradeLevel(profile, 'tank-bash'), rally: upgradeLevel(profile, 'tank-rally'), unbreakable: upgradeLevel(profile, 'tank-unbreakable'), quake: upgradeLevel(profile, 'tank-quake') };
}

export function mageLevelsOf(profile: PlayerProfile): MageLevels {
  return { focus: upgradeLevel(profile, 'mage-focus'), chain: upgradeLevel(profile, 'mage-chain'), fireball: upgradeLevel(profile, 'mage-fireball'), nova: upgradeLevel(profile, 'mage-nova'), surge: upgradeLevel(profile, 'mage-surge'), missiles: upgradeLevel(profile, 'mage-missiles'), meteor: upgradeLevel(profile, 'mage-meteor'), overload: upgradeLevel(profile, 'mage-overload'), echo: upgradeLevel(profile, 'mage-echo') };
}

export function chronoLevelsOf(profile: PlayerProfile): ChronoLevels {
  return { slow: upgradeLevel(profile, 'chrono-slow'), rewind: upgradeLevel(profile, 'chrono-rewind'), bank: upgradeLevel(profile, 'chrono-bank'), haste: upgradeLevel(profile, 'chrono-haste'), stasis: upgradeLevel(profile, 'chrono-stasis'), warp: upgradeLevel(profile, 'chrono-warp') };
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
              : cls === 'tank'
                ? upgradeLevel(profile, 'tank-power')
                : 0,
    ...(cls === 'berserker' ? { critDamage: upgradeLevel(profile, 'crit-damage'), doubleSwing: upgradeLevel(profile, 'double-swing'), drain: upgradeLevel(profile, 'drain') } : {}),
    ...(cls === 'chronomancer' ? { chrono: chronoLevelsOf(profile) } : {}),
    ...(cls === 'berserker' ? { berserk: berserkLevelsOf(profile) } : {}),
    ...(cls === 'tank' ? { tank: tankLevelsOf(profile) } : {}),
    ...(cls === 'mage' ? { mage: mageLevelsOf(profile) } : {}),
    ...(cls === 'healer' ? { healerBuffs: { empower: upgradeLevel(profile, 'healer-empower'), bulk: upgradeLevel(profile, 'healer-bulk'), shield: upgradeLevel(profile, 'healer-shield'), divine: upgradeLevel(profile, 'healer-divine'), swiftness: upgradeLevel(profile, 'healer-swiftness') } } : {}),
  };
}

/** Gold needed for the next level, or null when the upgrade is maxed out. */
export function nextUpgradeCost(def: UpgradeDef, currentLevel: number): number | null {
  if (currentLevel >= def.maxLevel) return null;
  const earlyLevels = Math.min(currentLevel, 9);
  const lateLevels = Math.max(0, currentLevel - 9);
  return Math.round(def.baseCost * def.growth ** earlyLevels * (def.lateGrowth ?? def.growth) ** lateLevels);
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
