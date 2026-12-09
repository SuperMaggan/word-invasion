/** Levels (0-5) of the Healer's Empower, Bulk up, Shield and Divine protection. */
export interface HealerBuffLevels {
  empower: number;
  bulk: number;
  shield: number;
  divine: number;
  /** Level of Heal swiftness, which shortens the heal's cooldown. */
  swiftness?: number;
}

/** Temporary effects a healer's heal leaves on a player; the ...Ttl fields count down in seconds. */
export interface PlayerBuffs {
  /** Extra laser damage. */
  empower: number;
  empowerTtl: number;
  /** Damage taken is reduced by this much. */
  bulk: number;
  bulkTtl: number;
  /** Damage the shield can still absorb before health is hit. */
  shield: number;
  shieldTtl: number;
  /** While above 0 the player takes no damage. */
  immuneTtl: number;
}

export const BUFF_SECONDS = 15;
export const shieldHealth = (level: number): number => 2 * level;
export const shieldSeconds = (level: number): number => 10 * level;
export const divineSeconds = (level: number): number => 5 * level;

const NO_BUFFS: PlayerBuffs = { empower: 0, empowerTtl: 0, bulk: 0, bulkTtl: 0, shield: 0, shieldTtl: 0, immuneTtl: 0 };

/** The spells a healer casts by typing a word: a heal and one per buff. */
export type Spell = 'heal' | 'empower' | 'bulk' | 'barrier' | 'divine';

export const SPELL_ICONS: Record<Spell, string> = { heal: '✚', empower: '⚔', bulk: '💪', barrier: '🛡', divine: '👼' };
export const SPELL_COLORS: Record<Spell, string> = { heal: '#3fcf5a', empower: '#d9722b', bulk: '#b8892b', barrier: '#3b79d8', divine: '#c9a227' };
const SPELL_ORDER: Spell[] = ['heal', 'empower', 'bulk', 'barrier', 'divine'];

export const isSpell = (kind: string): kind is Spell => (SPELL_ORDER as string[]).includes(kind);

/** Seconds before a spell can be cast again (heal: 1 second shorter per Heal swiftness level). */
export function spellCooldown(spell: Spell, levels: HealerBuffLevels | undefined): number {
  const base = { heal: 10, empower: 30, bulk: 30, barrier: 35, divine: 60 }[spell];
  return spell === 'heal' ? Math.max(1, base - (levels?.swiftness ?? 0)) : base;
}

/** The level of a buff spell; a heal has no buff level of its own. */
function spellLevel(levels: HealerBuffLevels | undefined, spell: Spell): number {
  if (spell === 'heal') return 1;
  return levels ? { empower: levels.empower, bulk: levels.bulk, barrier: levels.shield, divine: levels.divine }[spell] : 0;
}

/** The spells a healer with these buff levels can cast: always the heal, plus every unlocked buff. */
export function spellsFor(levels: HealerBuffLevels | undefined): Spell[] {
  return SPELL_ORDER.filter((s) => spellLevel(levels, s) > 0);
}

/** The buff a spell leaves on the target, merged over the ones they already have. Casting a heal leaves no buff. */
export function applySpell(current: PlayerBuffs | undefined, spell: Spell, levels: HealerBuffLevels | undefined): PlayerBuffs | undefined {
  const level = spellLevel(levels, spell);
  if (spell === 'heal' || level <= 0) return current;
  const next = { ...(current ?? NO_BUFFS) };
  if (spell === 'empower') Object.assign(next, { empower: Math.max(level, next.empowerTtl > 0 ? next.empower : 0), empowerTtl: BUFF_SECONDS });
  else if (spell === 'bulk') Object.assign(next, { bulk: Math.max(level, next.bulkTtl > 0 ? next.bulk : 0), bulkTtl: BUFF_SECONDS });
  else if (spell === 'barrier') Object.assign(next, { shield: shieldHealth(level), shieldTtl: shieldSeconds(level) });
  else next.immuneTtl = Math.max(next.immuneTtl, divineSeconds(level));
  return next;
}
export function tickBuffs(buffs: PlayerBuffs | undefined, dt: number): PlayerBuffs | undefined {
  if (!buffs) return undefined;
  const next: PlayerBuffs = {
    ...buffs,
    empowerTtl: Math.max(0, buffs.empowerTtl - dt),
    bulkTtl: Math.max(0, buffs.bulkTtl - dt),
    shieldTtl: Math.max(0, buffs.shieldTtl - dt),
    immuneTtl: Math.max(0, buffs.immuneTtl - dt),
  };
  return next.empowerTtl + next.bulkTtl + next.shieldTtl + next.immuneTtl > 0 ? next : undefined;
}

/** Immunity blocks all damage, then the shield absorbs what it can. */
export function absorbDamage(buffs: PlayerBuffs | undefined, damage: number): { damage: number; buffs: PlayerBuffs | undefined } {
  if (!buffs) return { damage, buffs };
  if (buffs.immuneTtl > 0) return { damage: 0, buffs };
  if (buffs.shieldTtl > 0 && buffs.shield > 0) {
    const absorbed = Math.min(buffs.shield, damage);
    return { damage: damage - absorbed, buffs: { ...buffs, shield: buffs.shield - absorbed } };
  }
  return { damage, buffs };
}

export const HASTE_SECONDS = 8;
/** Extra laser damage while hasted: 1, plus 1 per two levels. */
export const hasteBonus = (level: number): number => 1 + Math.floor(Math.max(0, level) / 2);

/** A chronomancer's haste is an empower that lasts HASTE_SECONDS; a stronger or longer empower already running is kept. */
export function applyHaste(current: PlayerBuffs | undefined, level: number): PlayerBuffs {
  const next = { ...(current ?? NO_BUFFS) };
  return { ...next, empower: Math.max(hasteBonus(level), next.empowerTtl > 0 ? next.empower : 0), empowerTtl: Math.max(HASTE_SECONDS, next.empowerTtl) };
}

/** A tank's barrier: absorbs charges hits for seconds; a stronger or longer one already running is kept. */
export function applyGuard(current: PlayerBuffs | undefined, charges: number, seconds: number): PlayerBuffs {
  const next = { ...(current ?? NO_BUFFS) };
  return { ...next, shield: Math.max(charges, next.shieldTtl > 0 ? next.shield : 0), shieldTtl: Math.max(seconds, next.shieldTtl) };
}

export const empowerBonus = (buffs: PlayerBuffs | undefined): number => (buffs && buffs.empowerTtl > 0 ? buffs.empower : 0);
export const bulkBonus = (buffs: PlayerBuffs | undefined): number => (buffs && buffs.bulkTtl > 0 ? buffs.bulk : 0);
