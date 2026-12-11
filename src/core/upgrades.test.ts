import { describe, expect, it } from 'vitest';
import { createProfile } from './game';
import { playerLevel } from './experience';
import { ARTIFACTS, artifactSource, artifactTier, classPointsAvailable, tierUnlocked, dropArtifact, grantArtifact, rollCoopDropRolls, buyUpgrade, chooseClass, rollCrit, drainHeal, swingDamage, unlearnClass, UNLEARN_COST, goldForKill, interestOn, interestRate, laserDamage, mageAreaRadius, MAX_ACTIVE_ARTIFACTS, nextUpgradeCost, toggleArtifact, upgradeLevel, upgradePercent, UPGRADES, loadoutOf, planShot, rageBonus, executeThreshold, lastStandMultiplier, factoryPayout, luckyDiceChance, spiceDeliveryMultiplier, harvesterLevelsOf, equippedArtifacts, hasArtifact } from './upgrades';

const houses = UPGRADES.find((u) => u.id === 'houses')!;

describe('berserker abilities', () => {
  const levels = { rage: 5, cleave: 0, execute: 1, rampage: 0, lastStand: 2, bloodbath: 0 };
  it('scales rage, execute and last stand', () => {
    expect(rageBonus(5, 3)).toBeCloseTo(0.15);
    expect(rageBonus(5, 20)).toBeCloseTo(0.25);
    expect(executeThreshold(1)).toBeCloseTo(0.25);
    expect(executeThreshold(0)).toBe(0);
    expect(lastStandMultiplier(2, 1)).toBeCloseTo(1.4);
    expect(lastStandMultiplier(2, 2)).toBe(1);
  });
  it('forces crits while rampage charges last, and heals on a last-stand crit', () => {
    const plan = planShot(levels, { streak: 0, rampage: 2 }, 1, 2, 0, 0, () => 0.99);
    expect(plan.crit).toBe(true);
    expect(plan.fury.rampage).toBe(1);
    expect(plan.heal).toBe(1);
    expect(planShot(levels, { streak: 0, rampage: 0 }, 5, 2, 0, 0, () => 0.99).crit).toBe(false);
  });
});

describe('upgrades', () => {
  it('limits equipped artifacts to 3, only drops unowned ones and only applies equipped ones', () => {
    let p = createProfile('p', 'P');
    for (let i = 0; i < 4; i++) p = dropArtifact(p, () => 0)!.profile;
    expect(p.artifacts).toHaveLength(4);
    expect(p.activeArtifacts).toHaveLength(MAX_ACTIVE_ARTIFACTS);
    expect(dropArtifact(p, () => 0.99)).toBeNull();
    expect(dropArtifact({ ...p, artifacts: ARTIFACTS.map((a) => a.id) }, () => 0)).toBeNull();
    expect(toggleArtifact(p, p.artifacts![3]!)).toBeNull();
    expect(goldForKill(p, 2)).toBe(3);
    expect(goldForKill(toggleArtifact(p, 'lucky-coin')!, 2)).toBe(2);
  });

  it('describes where each artifact tier drops, with its chance', () => {
    const text = (pick: (a: (typeof ARTIFACTS)[number]) => boolean) => artifactSource(ARTIFACTS.find(pick)!);
    expect(text((a) => !a.epic && !a.common)).toContain('20% chance');
    expect(text((a) => !!a.epic)).toContain('raid boss');
    expect(text((a) => !!a.common)).toContain('0.1% chance');
    expect(text((a) => !!a.mythic)).toContain('1% chance');
    expect(artifactTier(ARTIFACTS.find((a) => a.mythic)!)).toBe('mythic');
  });

  it('rolls co-op drops once per boss and per kill, and grants the picked missing artifact', () => {
    const always = () => 0;
    expect(rollCoopDropRolls(['wordcloud', 'raid'], 2, always).map((r) => r.tier)).toEqual(['boss', 'mythic']);
    expect(rollCoopDropRolls(['wordcloud', 'raid'], 4, always).map((r) => r.tier)).toEqual(['boss', 'mythic', 'common', 'common']);
    expect(rollCoopDropRolls(['raid'], 0, () => 0.1).map((r) => r.tier)).toEqual(['epic']);
    expect(rollCoopDropRolls(['raid'], 5, () => 0.9)).toEqual([]);
    const p = createProfile('p', 'P');
    const first = grantArtifact(p, { tier: 'boss', pick: 0 })!;
    expect(first.profile.artifacts).toEqual([first.artifact.id]);
    const last = grantArtifact(p, { tier: 'boss', pick: 0.999 })!;
    expect(last.artifact.id).not.toBe(first.artifact.id);
    expect(grantArtifact({ ...p, artifacts: ARTIFACTS.map((a) => a.id) }, { tier: 'epic', pick: 0 })).toBeNull();
  });

  it('allows only one active mythic while retaining additional mythics in the collection', () => {
    const first = grantArtifact(createProfile('p', 'P'), { tier: 'mythic', pick: 0 })!;
    const second = grantArtifact(first.profile, { tier: 'mythic', pick: 0 })!;
    expect(first.artifact.mythic).toBe(true);
    expect(second.artifact.mythic).toBe(true);
    expect(second.profile.activeArtifacts).toEqual([first.artifact.id]);
    expect(toggleArtifact(second.profile, second.artifact.id)).toBeNull();
    expect(toggleArtifact(second.profile, first.artifact.id)?.activeArtifacts).toEqual([]);
  });

  it('normalizes legacy active-artifact lists to one mythic and three total slots', () => {
    const profile = {
      ...createProfile('p', 'P'),
      artifacts: ['phoenix-heart', 'hourglass-dominion', 'spice-sovereign', 'lucky-coin'],
      activeArtifacts: ['phoenix-heart', 'hourglass-dominion', 'spice-sovereign', 'lucky-coin', 'lucky-coin'],
    };
    expect(equippedArtifacts(profile)).toEqual(['phoenix-heart', 'lucky-coin']);
    expect(hasArtifact(profile, 'phoenix-heart')).toBe(true);
    expect(hasArtifact(profile, 'hourglass-dominion')).toBe(false);
  });

  it('drops epic and mythic artifacts only from the raid boss', () => {
    const p = createProfile('p', 'P');
    expect(dropArtifact(p, () => 0)!.artifact.epic).toBeUndefined();
    const epic = dropArtifact(p, () => 0, 'epic')!;
    expect(epic.artifact.epic).toBe(true);
    expect(dropArtifact(p, () => 0.9, 'epic')).toBeNull();
    expect(dropArtifact(p, () => 0, 'mythic')!.artifact.mythic).toBe(true);
    expect(laserDamage(epic.profile)).toBe(laserDamage(p) + (epic.artifact.id === 'void-core' ? 3 : 0));
  });

  it('applies artifact trigger helpers and the strongest non-stacking spice bonus', () => {
    const profile = {
      ...createProfile('p', 'P'),
      upgrades: { bank: 1, factory: 1 },
      artifacts: ['old-compass', 'shiny-button', 'lucky-dice'],
      activeArtifacts: ['old-compass', 'shiny-button', 'lucky-dice'],
    };
    expect(interestOn(profile, 250, 2)).toBe(22);
    expect(factoryPayout(profile, 5)).toBe(4);
    expect(luckyDiceChance(profile.activeArtifacts, 15)).toBe(0.1);
    const spice = {
      ...profile,
      artifacts: ['spice-ledger', 'spice-sovereign'],
      activeArtifacts: ['spice-ledger', 'spice-sovereign'],
    };
    expect(spiceDeliveryMultiplier(spice)).toBe(1.25);
    expect(harvesterLevelsOf(spice)).toMatchObject({ capacityBonus: 0.5, goldBonus: 1 });
  });

  it('drops common artifacts very rarely, and never from the boss tier', () => {
    const p = createProfile('p', 'P');
    expect(dropArtifact(p, () => 0.0005, 'common')!.artifact.common).toBe(true);
    expect(dropArtifact(p, () => 0.002, 'common')).toBeNull();
    expect(dropArtifact(p, () => 0)!.artifact.common).toBeUndefined();
  });

  it('reports the share of available upgrade levels owned', () => {
    const p = createProfile('p', 'P');
    expect(upgradePercent(p)).toBe(0);
    const maxed = Object.fromEntries(UPGRADES.filter((u) => !u.id.endsWith('-power')).map((u) => [u.id, u.maxLevel]));
    expect(upgradePercent({ ...p, upgrades: maxed })).toBe(100);
    expect(upgradePercent({ ...p, upgrades: { houses: 10 } })).toBeGreaterThan(0);
  });

  it('refinery adds 0.75 gold per level to kills', () => {
    const p = { ...createProfile('p', 'P'), upgrades: { refinery: 4 } };
    expect(goldForKill(p, 2)).toBe(5);
    expect(goldForKill(createProfile('p', 'P'), 2)).toBe(2);
  });

  it('first house level costs 10 and later levels cost more', () => {
    const costs = Array.from({ length: houses.maxLevel }, (_, l) => nextUpgradeCost(houses, l)!);
    expect(costs[0]).toBe(10);
    expect(costs.every((c, i) => i === 0 || c > costs[i - 1]!)).toBe(true);
    expect(nextUpgradeCost(houses, houses.maxLevel)).toBeNull();
  });

  it('raises every base upgrade to level 20 and steepens costs after level 10', () => {
    const baseUpgrades = UPGRADES.filter((upgrade) => upgrade.sectionId === 'base' && upgrade.id !== 'houses');
    expect(baseUpgrades.every((upgrade) => upgrade.maxLevel === 20)).toBe(true);
    expect(houses.maxLevel).toBe(10);
    for (const upgrade of baseUpgrades) {
      expect(upgrade.lateGrowth).toBe(2);
      expect(nextUpgradeCost(upgrade, 9)).toBe(Math.round(upgrade.baseCost * upgrade.growth ** 9));
      expect(nextUpgradeCost(upgrade, 10)).toBe(Math.round(upgrade.baseCost * upgrade.growth ** 9 * 2));
      expect(nextUpgradeCost(upgrade, 11)).toBe(Math.round(upgrade.baseCost * upgrade.growth ** 9 * 2 ** 2));
      expect(nextUpgradeCost(upgrade, 20)).toBeNull();
    }
  });

  it('spends gold on purchase and refuses when unaffordable or maxed', () => {
    const p = { ...createProfile('p', 'P'), gold: 12 };
    const bought = buyUpgrade(p, houses)!;
    expect(bought.gold).toBe(2);
    expect(upgradeLevel(bought, 'houses')).toBe(1);
    expect(p.gold).toBe(12);
    expect(buyUpgrade(bought, houses)).toBeNull();

    const maxed = { ...p, gold: 99999, upgrades: { houses: houses.maxLevel } };
    expect(buyUpgrade(maxed, houses)).toBeNull();
  });

  it('bank pays 5% of the gold won at level 1 and 5% more per level', () => {
    expect(interestRate(0)).toBe(0);
    expect(interestRate(1)).toBeCloseTo(0.05);
    expect(interestRate(10)).toBeCloseTo(0.5);
    expect(interestRate(20)).toBeCloseTo(1);
    const p = { ...createProfile('p', 'P'), gold: 99999, upgrades: { bank: 2 } };
    expect(interestOn(p, 250)).toBe(25);
    expect(interestOn({ ...p, upgrades: {} }, 250)).toBe(0);
  });

  it('laser adds 1 damage per level', () => {
    expect(laserDamage({ ...createProfile('p', 'P'), upgrades: { laser: 3 } })).toBe(4);
  });

  it('a class costs 100 gold and can only be chosen once; its upgrade needs that class', () => {
    const p = { ...createProfile('p', 'P'), exp: 100000, gold: 400 };
    const healer = chooseClass(p, 'healer')!;
    expect(healer.gold).toBe(300);
    expect(chooseClass(healer, 'tank')).toBeNull();
    expect(chooseClass({ ...p, gold: 99 }, 'tank')).toBeNull();
    const power = UPGRADES.find((u) => u.id === 'healer-power')!;
    expect(buyUpgrade(p, power)).toBeNull();
    expect(upgradeLevel(buyUpgrade(healer, power)!, 'healer-power')).toBe(1);
  });

  it('a class needs level 4', () => {
    const p = { ...createProfile('p', 'P'), gold: 400 };
    expect(chooseClass(p, 'mage')).toBeNull();
    expect(chooseClass({ ...p, exp: 100000 }, 'mage')).not.toBeNull();
  });

  it('unlearning a class costs gold and refunds its class points; learning it again costs gold', () => {
    const mage = { ...chooseClass({ ...createProfile('p', 'P'), exp: 100000, gold: 500 }, 'mage')!, upgrades: { 'mage-power': 2, houses: 1 } };
    expect(unlearnClass({ ...mage, gold: UNLEARN_COST - 1 })).toBeNull();
    const none = unlearnClass(mage)!;
    expect(none.playerClass).toBeUndefined();
    expect(none.gold).toBe(mage.gold - UNLEARN_COST);
    expect(none.upgrades).toEqual({ houses: 1 });
    expect(chooseClass({ ...none, gold: 0 }, 'mage')).toBeNull();
    expect(chooseClass(none, 'mage')!.gold).toBe(none.gold - 100);
  });

  it('class upgrades cost class points (one per level after the first) and tiers unlock at 5 points', () => {
    const p = { ...createProfile('p', 'P'), exp: 55, playerClass: 'berserker' as const };
    expect(playerLevel(p)).toBe(3);
    expect(classPointsAvailable(p)).toBe(2);
    const chance = UPGRADES.find((u) => u.id === 'crit-chance')!;
    const damage = UPGRADES.find((u) => u.id === 'double-swing')!;
    const one = buyUpgrade(p, chance)!;
    expect(one.gold).toBe(p.gold);
    expect(classPointsAvailable(one)).toBe(1);
    expect(classPointsAvailable(buyUpgrade(one, chance)!)).toBe(0);
    expect(buyUpgrade(buyUpgrade(one, chance)!, chance)).toBeNull();
    const rich = { ...p, exp: 100000 };
    expect(buyUpgrade(rich, damage)).toBeNull();
    const five = { ...rich, upgrades: { 'crit-chance': 5 } };
    expect(tierUnlocked(five, damage)).toBe(true);
    expect(buyUpgrade(five, damage)).not.toBeNull();
  });

  it('Berserker crits scale with Crit chance and Crit damage', () => {
    expect(rollCrit(1, 0, 5, () => 0.5)).toEqual({ damage: 1, crit: false });
    expect(rollCrit(1, 0, 0, () => 0.029).crit).toBe(true);
    expect(rollCrit(1, 0, 0, () => 0.03).crit).toBe(false);
    expect(rollCrit(1, 2, 0, () => 0.12)).toEqual({ damage: 2, crit: true });
    expect(rollCrit(1, 2, 0, () => 0.15)).toEqual({ damage: 1, crit: false });
    expect(rollCrit(4, 5, 5, () => 0).damage).toBe(12);
    expect(swingDamage(10, 1)).toBe(10);
    expect(swingDamage(10, 3)).toBe(14);
    expect(drainHeal(0, 4, 1)).toEqual({ heal: 0, carry: 0.2 });
    expect(drainHeal(0.9, 4, 1).heal).toBe(1);
    expect(drainHeal(0, 100, 2)).toEqual({ heal: 10, carry: 0 });
    const p = chooseClass({ ...createProfile('p', 'P'), exp: 100000, gold: 500 }, 'berserker')!;
    const lo = loadoutOf({ ...p, upgrades: { 'crit-chance': 3, 'crit-damage': 4 } });
    expect(lo).toMatchObject({ playerClass: 'berserker', classPower: 3, critDamage: 4 });
    expect(buyUpgrade({ ...p, playerClass: 'mage' }, UPGRADES.find((u) => u.id === 'crit-damage')!)).toBeNull();
  });

  it('Mage power increases area radius and is included in the multiplayer loadout', () => {
    const p = chooseClass({ ...createProfile('p', 'P'), exp: 100000, gold: 500 }, 'mage')!;
    const power = UPGRADES.find((u) => u.id === 'mage-power')!;
    expect(mageAreaRadius(0)).toBe(50);
    expect(mageAreaRadius(2)).toBeGreaterThan(mageAreaRadius(1));
    expect(buyUpgrade(p, power)).not.toBeNull();
    expect(loadoutOf({ ...p, upgrades: { 'mage-power': 2 } }).classPower).toBe(2);
  });
});
