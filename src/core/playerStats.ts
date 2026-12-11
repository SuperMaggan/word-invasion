import { spellCooldown, shieldHealth, shieldSeconds, divineSeconds, BUFF_SECONDS, hasteBonus, HASTE_SECONDS } from './buffs';
import type { PlayerProfile } from './types';
import {
  BASE_CRIT_CHANCE,
  FIREBALL_RADIUS,
  FORTIFY_SECONDS,
  METEOR_RADIUS,
  RAGE_MAX_KILLS,
  BASH_RADIUS,
  bashSeconds,
  bulwarkChance,
  chainChance,
  cleaveChance,
  CLASSES,
  critGearOf,
  equippedArtifacts,
  echoChance,
  executeThreshold,
  FACTORY_SECONDS,
  factoryGold,
  fireballDamage,
  focusBonus,
  fortifyCharges,
  freezeSeconds,
  killGoldBonus,
  healAmount,
  interestOn,
  laserDamage,
  lastStandMultiplier,
  mageAreaRadius,
  maxLives,
  meteorDamage,
  missileBolts,
  novaSeconds,
  overloadChance,
  quakeDistance,
  rampageShots,
  retaliateChance,
  rewindDistance,
  slowAmount,
  stasisSeconds,
  surgeBonus,
  SURGE_KILLS,
  swingDamage,
  tauntSeconds,
  upgradeLevel,
  warpSeconds,
  hasArtifact,
} from './upgrades';

export interface StatRow {
  label: string;
  value: string;
}

export interface StatGroup {
  title: string;
  rows: StatRow[];
}

const pct = (n: number): string => `${+(n * 100).toFixed(1)}%`;
const sec = (n: number): string => `${+n.toFixed(1)} s`;

/** Every number that shapes how the player performs, with upgrades, class and equipped artifacts already applied. */
export function playerStats(profile: PlayerProfile): StatGroup[] {
  const lvl = (id: string): number => upgradeLevel(profile, id);
  const cls = profile.playerClass ?? null;
  const berserker = cls === 'berserker';
  const gear = critGearOf(equippedArtifacts(profile));
  const critChance = BASE_CRIT_CHANCE + (berserker ? lvl('crit-chance') * 0.06 : 0) + gear.chance;
  const critDamage = 2 + (berserker ? 0.2 * lvl('crit-damage') : 0) + gear.damage;
  const damage = laserDamage(profile);
  const wall = lvl('wall');
  const houses = lvl('houses');
  const bank = lvl('bank');
  const bankBonus = bank > 0 ? interestOn(profile, 100) / 100 : 0;
  const factory = factoryGold(profile);

  const groups: StatGroup[] = [
    {
      title: 'Offense',
      rows: [
        { label: 'Laser damage', value: String(damage) },
        { label: 'Crit chance', value: pct(critChance) },
        { label: 'Crit damage', value: `${Math.round(critDamage * 100)}% (${Math.max(damage + 1, Math.round(damage * critDamage))} per crit)` },
      ],
    },
    {
      title: 'Defense',
      rows: [
        { label: 'Lives', value: String(maxLives(profile)) },
        { label: 'Wall', value: wall > 0 ? `-${wall} damage taken (minimum 1)` : 'No reduction' },
      ],
    },
    {
      title: 'Economy',
      rows: [
        { label: 'Bonus gold per kill', value: `+${killGoldBonus(profile)}` },
        { label: 'Factory', value: factory > 0 ? `${factory} gold / ${FACTORY_SECONDS} s` : 'None' },
        { label: 'Bank interest', value: bank > 0 ? pct(bankBonus) : 'None' },
      ],
    },
    {
      title: 'Support',
      rows: [
        { label: 'Houses', value: houses > 0 ? `${houses} (${Math.round((houses / 12) * 100)}% of each word shown)` : 'None' },
        { label: 'Missile deck', value: lvl('missile-deck') > 0 ? `Level ${lvl('missile-deck')}` : 'None' },
        { label: 'Equipped artifacts', value: String((profile.activeArtifacts ?? []).filter((id) => hasArtifact(profile, id)).length) },
      ],
    },
  ];

  const classRows = cls ? classStats(profile, damage) : [];
  if (cls) groups.push({ title: CLASSES.find((c) => c.id === cls)?.name ?? 'Class', rows: classRows });
  return groups;
}

function classStats(profile: PlayerProfile, damage: number): StatRow[] {
  const lvl = (id: string): number => upgradeLevel(profile, id);
  const row = (label: string, level: number, value: string): StatRow => ({ label, value: level > 0 ? value : '-' });
  switch (profile.playerClass) {
    case 'berserker': {
      const rage = lvl('berserk-rage');
      const stand = lvl('berserk-last-stand');
      return [
        row('Rage (per kill, up to ' + RAGE_MAX_KILLS + ')', rage, `+${pct(rage * 0.01)} crit chance`),
        row('Cleave', lvl('berserk-cleave'), `${pct(cleaveChance(lvl('berserk-cleave')))} chance to hit another enemy`),
        row('Execute', lvl('berserk-execute'), `Kills enemies below ${pct(executeThreshold(lvl('berserk-execute')))} health`),
        row('Rampage', lvl('berserk-rampage'), `${rampageShots(lvl('berserk-rampage'))} guaranteed crits`),
        row('Last stand', stand, `x${lastStandMultiplier(stand, 1)} damage at 1 life (${Math.max(damage, Math.round(damage * lastStandMultiplier(stand, 1)))})`),
        row('Double swing', lvl('double-swing'), `${swingDamage(damage, lvl('double-swing'))} damage to two enemies`),
        row('Drain', lvl('drain'), `Heals ${pct(0.05 * lvl('drain'))} of a killed enemy's health`),
      ];
    }
    case 'mage': {
      const l = (id: string): number => lvl(`mage-${id}`);
      return [
        { label: 'Blast radius', value: `${mageAreaRadius(lvl('mage-power'))}` },
        row('Focus', l('focus'), `+${focusBonus(l('focus'))} damage`),
        row('Chain lightning', l('chain'), `${pct(chainChance(l('chain')))} chance`),
        row('Fireball', l('fireball'), `${fireballDamage(l('fireball'))} damage, radius ${FIREBALL_RADIUS}`),
        row('Nova', l('nova'), `Slows for ${novaSeconds(l('nova'))} s`),
        row('Surge', l('surge'), `+${surgeBonus(l('surge'), SURGE_KILLS)} damage after ${SURGE_KILLS} kills`),
        row('Missiles', l('missiles'), `${missileBolts(l('missiles'))} bolts`),
        row('Meteor', l('meteor'), `${meteorDamage(l('meteor'))} damage, radius ${METEOR_RADIUS}`),
        row('Overload', l('overload'), `${pct(overloadChance(l('overload')))} chance`),
        row('Echo', l('echo'), `${pct(echoChance(l('echo')))} chance`),
      ];
    }
    case 'chronomancer': {
      const l = (id: string): number => lvl(`chrono-${id}`);
      return [
        { label: 'Time freeze', value: sec(freezeSeconds(lvl('chrono-power'))) },
        row('Slow', l('slow'), `Enemies ${pct(slowAmount(l('slow')))} slower`),
        row('Rewind', l('rewind'), `Pushes enemies back ${rewindDistance(l('rewind'))}`),
        row('Haste', l('haste'), `+${hasteBonus(l('haste'))} damage for ${HASTE_SECONDS} s`),
        row('Stasis', l('stasis'), sec(stasisSeconds(l('stasis')))),
        row('Warp', l('warp'), sec(warpSeconds(l('warp')))),
      ];
    }
    case 'tank': {
      const l = (id: string): number => lvl(`tank-${id}`);
      return [
        { label: 'Taunt', value: sec(tauntSeconds(lvl('tank-power'))) },
        row('Skin', l('skin'), `+${l('skin')} lives`),
        row('Retaliate', l('retaliate'), `${pct(retaliateChance(l('retaliate')))} chance`),
        row('Fortify', l('fortify'), `${fortifyCharges(l('fortify'))} charges for ${FORTIFY_SECONDS} s`),
        row('Bulwark', l('bulwark'), `${pct(bulwarkChance(l('bulwark')))} chance to block`),
        row('Bash', l('bash'), `Stuns for ${sec(bashSeconds(l('bash')))} in radius ${BASH_RADIUS}`),
        row('Quake', l('quake'), `Pushes enemies back ${quakeDistance(l('quake'))}`),
      ];
    }
    case 'healer': {
      const swiftness = lvl('healer-swiftness');
      const buffs = { empower: lvl('healer-empower'), bulk: lvl('healer-bulk'), shield: lvl('healer-shield'), divine: lvl('healer-divine'), swiftness };
      return [
        { label: 'Heal', value: `${healAmount(lvl('healer-power'))} lives every ${sec(spellCooldown('heal', buffs))}` },
        row('Empower', buffs.empower, `+${buffs.empower} damage for ${BUFF_SECONDS} s`),
        row('Bulk up', buffs.bulk, `-${buffs.bulk} damage taken for ${BUFF_SECONDS} s`),
        row('Shield', buffs.shield, `${shieldHealth(buffs.shield)} damage for ${shieldSeconds(buffs.shield)} s`),
        row('Divine protection', buffs.divine, `Immune for ${divineSeconds(buffs.divine)} s`),
      ];
    }
    default:
      return [];
  }
}
