import { createAbilityBar } from '../ui/abilityBar';
import { abilityStatuses, castMage, mageFollowups, lastBreath, activatePickup, bankTime, pickupKindsFor, stepPickups, takePickup, type PickupSpec } from '../core/abilities';
import { empowerBonus } from '../core/buffs';
import { accuracy, commitRun, emptyRun, recordKill, recordMiss, type RunStats } from '../core/stats';
import { addGold, applyAnswer, clearDifficulty } from '../core/game';
import { allBossesSlain, ARTIFACT_POPUP_SECONDS, chainStrike, clickCloudWord, cloudHit, createBattle, ENEMY_GOLD, enemyTypesAt, type Enemy, fire, fireMiss, isBoss, isDefeated, isSummoned, stepBattle, swing, cleave, bloodbath, strike, quake } from '../core/battle';
import { addExp, ENEMY_EXP, playerLevel } from '../core/experience';
import { bossLivesFor, difficultySettings, enemyQuota, MAX_DIFFICULTY } from '../core/difficulty';
import { ENEMY_INFO, markEnemiesSeen } from '../core/enemies';
import type { PlayerProfile } from '../core/types';
import { ARTIFACTS, dropArtifact, hasArtifact, harvesterLevelsOf, critGearOf, drainHeal, healAmount, loadoutOf, equippedArtifacts, type ArtifactDef, artifactTier, FACTORY_SECONDS, factoryPayout, freezeSeconds, goldForKill, interestOn, laserDamage, luckyDiceChance, mageAreaRadius, rollCrit, maxLives, spiceDeliveryMultiplier, swingDamage, upgradeLevel, berserkLevelsOf, planShot, cleaveChance, rampageShots, NO_FURY, type Fury, tankLevelsOf, retaliateChance, bulwarkChance, quakeDistance, mageLevelsOf, surgeBonus, focusBonus } from '../core/upgrades';
import { canvasToWorld, drawEnemyIcon, renderWorld } from '../ui/worldRenderer';
import { avatarOf } from '../ui/avatars';
import { skullSvg } from '../ui/skullIcons';
import { ensureDailyQuests, recordQuestEvent } from '../core/quests';
import { playerBaseLabel, updateAchievements } from '../core/achievements';
import { freeSlot, generateSpiceFields, NEW_FIELD_SECONDS, sendHarvester, spawnSpiceField, spiceFieldCount } from '../core/harvester';
import { dispelWorm, stepWorm } from '../core/worm';
import { attachTouchInput } from '../ui/touchInput';
import { PLAYER_ID, ME, MAX_FIELD_STRETCH, repo, levels, world, root, CANVAS_HTML, useWorldTheme, DIRECTION_KEY, isReversed, getLevel, gameSpeed, cycleGameSpeed } from '../app/context';
import { showBaseBehind, showIntro } from './intro';
import { showUpgrade } from './upgrades';
import { showWeekSelect } from './weekSelect';
import { showCompletionSplash } from '../ui/completionSplash';

export async function startLevel(profile: PlayerProfile, levelId: string, difficulty = 1): Promise<void> {
  const level = await getLevel(levelId);
  if (!level) return;
  await useWorldTheme(level.worldId);
  root.innerHTML = `<div class="screen"><h1></h1><p></p><div class="start-options"><button id="direction" title="Switch translation direction"></button><button id="speed" type="button"></button></div><ul id="words" class="wordlist"></ul><div><button id="back">Back</button> <button id="defend">Defend</button></div></div>`;
  const speedBtn = root.querySelector<HTMLButtonElement>('#speed')!;
  const labelSpeed = () => {
    const s = gameSpeed();
    speedBtn.textContent = `${'>'.repeat(s === 1 ? 1 : s === 1.5 ? 2 : 3)} ${s}`;
    speedBtn.title = `Game speed ×${s}`;
    speedBtn.setAttribute('aria-label', `Game speed ×${s}. Change speed`);
  };
  labelSpeed();
  speedBtn.addEventListener('click', () => {
    cycleGameSpeed();
    labelSpeed();
  });
  const direction = root.querySelector<HTMLButtonElement>('#direction')!;
  if (level.quiz) direction.remove();
  direction.textContent = '⇄';
  direction.setAttribute('aria-label', 'Switch translation direction');
  direction.addEventListener('click', () => {
    window.localStorage.setItem(DIRECTION_KEY, isReversed() ? '0' : '1');
    void startLevel(profile, levelId, difficulty);
  });
  root.querySelector('h1')!.textContent = level.name;
  const info = root.querySelector('p')!;
  info.textContent = `Difficulty ${difficulty} · ${level.words.length} words · ${difficultySettings(difficulty).boss ? 'boss fight' : `${enemyQuota(difficulty, level.words.length)} enemies`}`;
  const skull = document.createElement('div');
  skull.className = 'level-skull';
  skull.title = `Difficulty ${difficulty}`;
  skull.innerHTML = skullSvg(difficulty);
  const badges = document.createElement('div');
  badges.className = 'level-badges';
  badges.append(skull);
  for (const type of enemyTypesAt(difficulty)) {
    const icon = document.createElement('canvas');
    icon.className = 'level-enemy';
    icon.title = ENEMY_INFO.find((i) => i.type === type)?.name ?? type;
    drawEnemyIcon(icon, type);
    icon.style.width = icon.style.height = '40px';
    badges.append(icon);
  }
  root.querySelector('h1')!.after(badges);
  const s = difficultySettings(difficulty);
  const modifiers = document.createElement('div');
  modifiers.className = 'level-modifiers';
  for (const [label, value] of [
    ['Speed', `×${s.speedMultiplier.toFixed(1)}`],
    ['Spawn every', `${s.spawnInterval.toFixed(1)}s`],
    ['Max enemies', String(s.maxEnemies)],
    ['Gold', `×${s.goldMultiplier.toFixed(1)}`],
    ...(s.boss ? [['Boss lives', s.bosses.map((b) => bossLivesFor(s.level, b)).join(' + ')]] : []),
  ] as [string, string][]) {
    const chip = document.createElement('span');
    chip.className = 'level-modifier';
    chip.innerHTML = `${label} <b>${value}</b>`;
    modifiers.append(chip);
  }
  badges.after(modifiers);
  showBaseBehind(profile);
  const list = root.querySelector('#words')!;
  for (const w of level.words) {
    const li = document.createElement('li');
    li.textContent = `${w.prompt} → ${w.answers.join(' / ')}`;
    list.append(li);
  }
  root.querySelector('#defend')!.addEventListener('click', () => void runLevel(profile, levelId, difficulty));
  root.querySelector('#back')!.addEventListener('click', () => void showWeekSelect(profile, level.worldId));
}

export interface RunSummary {
  stats: RunStats;
  killGold: number;
  killExp?: number;
  factoryGold: number;
  harvesterGold?: number;
  interest: number;
  firstClearGold?: number;
  artifact?: ArtifactDef;
}

export async function runLevel(initial: PlayerProfile, levelId: string, difficulty = 1): Promise<void> {
  const level = await getLevel(levelId);
  if (!level) return;
  await useWorldTheme(level.worldId);

  const settings = difficultySettings(difficulty);
  let profile = ensureDailyQuests(initial);
  let battle = createBattle(maxLives(profile));
  const harvesterLevels = harvesterLevelsOf(profile);
  const harvesterCount = harvesterLevels.count;
  const fields = harvesterCount > 0 ? generateSpiceFields(world, spiceFieldCount(settings.level), settings.level) : [];
  if (harvesterCount > 0) battle = { ...battle, fields, harvesters: Array.from({ length: harvesterCount }, (_, slot) => sendHarvester(harvesterLevels, world, slot, fields)) };
  let harvesterEarned = 0;
  let typed = '';
  // Words destroyed in this run; kept separate so a completed level can be replayed.
  const sessionMastered: string[] = [];
  const run = emptyRun();
  let killGold = 0;
  let killExp = 0;
  let factoryEarned = 0;
  let droppedArtifact: ArtifactDef | undefined;
  let factoryClock = 0;
  let factoryPayoutCount = 0;
  let fieldClock = 0;
  let sandglassClock = 30;
  let answerCount = 0;
  let nonCritShots = 0;
  let scholarStreak = 0;
  let scholarBonusSeconds = 0;
  let critHealCooldown = 0;
  let bossesDefeated = 0;
  let phoenixHeartUsed = false;
  let wormWardUsed = false;
  let drainCarry = 0;
  let fury: Fury = NO_FURY;
  let breathSpent = false;
  const mage = profile.playerClass === 'mage' ? mageLevelsOf(profile) : undefined;
  const tank = profile.playerClass === 'tank' ? tankLevelsOf(profile) : undefined;
  const pickupSpecs: PickupSpec[] = [];
  for (const kind of pickupKindsFor(profile.playerClass, false, loadoutOf(profile).healerBuffs, loadoutOf(profile).doubleSwing, loadoutOf(profile).chrono, loadoutOf(profile).berserk, tank, mage)) pickupSpecs.push({ owner: ME, kind, levels: loadoutOf(profile).healerBuffs });
  const baseDamage = laserDamage(profile);
  const freezeFor = freezeSeconds(profile.playerClass === 'chronomancer' ? upgradeLevel(profile, 'chrono-power') : 0);
  let last = performance.now();
  const speed = gameSpeed();
  let frame = 0;

  root.innerHTML = `<div class="battle">${CANVAS_HTML}<div class="game-title"><span class="game-title-brand">Word Invasion</span>:<span class="game-title-level"></span><span class="game-title-skull"></span></div><div class="kill-count"></div><p id="hud" class="hint"></p><button id="hide-answer-hint" class="hide-answer-hint" type="button" hidden>Hide tip</button><div id="paused" class="paused" hidden>Paused<div class="pause-menu"><button id="resume">Resume</button><button id="abandon">Abandon base</button></div></div></div>`;
  const worldName = (await levels.listWorlds()).find((w) => w.id === level.worldId)?.name ?? level.worldId;
  root.querySelector('.game-title-level')!.textContent = `${worldName} – ${level.name} –`;
  const titleSkull = root.querySelector<HTMLElement>('.game-title-skull')!;
  titleSkull.title = `Difficulty ${settings.level}`;
  titleSkull.innerHTML = skullSvg(settings.level);
  const canvas = root.querySelector('canvas')!;
  const hud = root.querySelector('#hud')!;
  const hideAnswerHint = root.querySelector<HTMLButtonElement>('#hide-answer-hint')!;
  const firstAnswerKey = `word-invasion:first-answer:v1:${profile.id}`;
  let coachFirstAnswer = window.localStorage.getItem(firstAnswerKey) !== '1';
  let idleHintSeconds = 0;
  const clearAnswerHint = () => {
    coachFirstAnswer = false;
    window.localStorage.setItem(firstAnswerKey, '1');
    hud.classList.remove('first-answer-coach');
    hideAnswerHint.hidden = true;
    hud.textContent = 'Esc to pause';
    root.querySelector<HTMLInputElement>('.touch-input')?.setAttribute('placeholder', 'Type here, then Enter');
  };
  if (coachFirstAnswer) {
    hud.classList.add('first-answer-coach');
    hideAnswerHint.hidden = false;
    hideAnswerHint.addEventListener('click', clearAnswerHint);
  }
  const killCount = root.querySelector('.kill-count')!;
  const updateAbilities = createAbilityBar(root.querySelector<HTMLElement>('.battle')!);
  const abilityKinds = pickupSpecs.map((s) => s.kind);
  // The boss, when there is one, comes on top of the regular quota.
  const totalEnemies = enemyQuota(settings.level, level.words.length) + (settings.boss ? settings.bosses.length : 0);
  const pausedOverlay = root.querySelector<HTMLElement>('#paused')!;
  let paused = false;

  function togglePause(): void {
    paused = !paused;
    pausedOverlay.hidden = !paused;
    if (paused) {
      cancelAnimationFrame(frame);
    } else {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  const stop = () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('keydown', onKey);
  };

  let pendingFinish: { message: string; won: boolean; remaining: number } | null = null;
  const finishImmediately = async (message: string, won = false) => {
    const splash = showCompletionSplash(root, { outcome: won ? 'win' : 'loss' });
    stop();
    profile = commitRun(profile, levelId, level.words, run, won);
    let interest = 0;
    let firstClearGold = 0;
    if (won) {
      const cleared = clearDifficulty(profile, levelId, settings.level);
      profile = cleared.profile;
      profile = recordQuestEvent(profile, { kind: 'clear', difficulty: settings.level });
      firstClearGold = cleared.goldReward;
      interest = interestOn(profile, killGold + factoryEarned + harvesterEarned, bossesDefeated);
      profile = { ...profile, gold: profile.gold + interest };
    }
    profile = updateAchievements(profile);
    await repo.save(profile);
    await splash;
    if (won) {
      await showLevelComplete(profile, levelId, settings.level, { stats: run, killGold, killExp, factoryGold: factoryEarned, harvesterGold: harvesterEarned, interest, firstClearGold, ...(droppedArtifact ? { artifact: droppedArtifact } : {}) });
      return;
    }
    root.innerHTML = `<div class="screen"><h1>${level.name}</h1><p>${message}</p><div><button id="again">Play again</button> <button id="back">Back</button></div></div>`;
    root.querySelector('#again')!.addEventListener('click', () => void startLevel(profile, levelId, settings.level));
    root.querySelector('#back')!.addEventListener('click', () => void showWeekSelect(profile, level.worldId));
  };

  const finish = async (message: string, won = false) => {
    if (pendingFinish) return;
    const artifactPopupTime = Math.max(0, ...battle.popups.filter((popup) => popup.icon).map((popup) => popup.ttl));
    if (artifactPopupTime > 0) {
      pendingFinish = { message, won, remaining: artifactPopupTime };
      return;
    }
    await finishImmediately(message, won);
  };

  if (import.meta.env.DEV) {
    const devTools = document.createElement('div');
    devTools.className = 'dev-tools';
    const devButton = (label: string, action: () => void) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.textContent = label;
      button.addEventListener('mousedown', (e) => e.preventDefault());
      button.addEventListener('click', () => {
        if (paused || pendingFinish) return;
        action();
      });
      devTools.append(button);
    };
    devButton('Win (dev)', () => {
      if (settings.boss) {
        battle = { ...battle, enemies: battle.enemies.filter((enemy) => !isBoss(enemy.type)) };
        void finish('Boss defeated! Level complete!', true);
        return;
      }
      const quota = enemyQuota(settings.level, level.words.length);
      for (const word of level.words) {
        if (sessionMastered.length >= quota) break;
        sessionMastered.push(word.id);
      }
      void finish('Level complete!', true);
    });
    devButton('Lose (dev)', () => void finish('The base has fallen!'));
    const dropTiers = ['common', 'boss', 'epic', 'mythic'] as const;
    let nextTier = 0;
    devButton('Drop (dev)', () => {
      const tier = dropTiers[nextTier++ % dropTiers.length]!;
      const artifact = ARTIFACTS.find((a) => artifactTier(a) === tier);
      if (!artifact) return;
      const pos = { x: world.size * (0.3 + Math.random() * 0.4), y: world.size * 0.4 };
      battle = { ...battle, popups: [...battle.popups, { pos, amount: 0, icon: artifact.icon, tier, ttl: ARTIFACT_POPUP_SECONDS }] };
    });
    root.querySelector('.battle')!.append(devTools);
  }

  const showArtifactDrop = (artifact: ArtifactDef, enemy: Enemy) => {
    droppedArtifact = artifact;
    battle = {
      ...battle,
      popups: [...battle.popups, { pos: enemy.pos, amount: 0, icon: artifact.icon, tier: artifactTier(artifact), ttl: ARTIFACT_POPUP_SECONDS }],
    };
  };

  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      togglePause();
      e.preventDefault();
      return;
    }
    if (paused || pendingFinish) return;
    if (e.key === 'Enter') {
      submit();
      typed = '';
    } else if (e.key === 'Backspace') {
      typed = typed.slice(0, -1);
    } else if (e.key.length === 1) {
      typed += e.key;
    } else {
      return;
    }
    e.preventDefault();
  }

  function submit(): void {
    if (pendingFinish) return;
    const driven = dispelWorm(battle, typed);
    if (driven) {
      battle = driven;
      return;
    }
    const surged = surgeBonus(mage?.surge ?? 0, fury.streak);
    const damage = baseDamage + empowerBonus(battle.buffs) + surged;
    const splashRadius = profile.playerClass === 'mage' ? mageAreaRadius(upgradeLevel(profile, 'mage-power')) : 0;
    const berserker = profile.playerClass === 'berserker';
    const berserk = berserker ? berserkLevelsOf(profile) : undefined;
    const artifacts = equippedArtifacts(profile);
    const gear = critGearOf(artifacts);
    const shotGear = { ...gear, chance: gear.chance + luckyDiceChance(artifacts, nonCritShots) };
    const critPlan = planShot(berserk, fury, battle.baseHealth, damage, berserker ? upgradeLevel(profile, 'crit-chance') : 0, berserker ? upgradeLevel(profile, 'crit-damage') : 0, Math.random, shotGear);
    const roll = berserker ? critPlan : rollCrit(damage, 0, 0, Math.random, shotGear.chance, false, shotGear.damage);
    const goldFor = (g: number) => goldForKill(profile, g, settings.goldMultiplier);
    const result = fire(battle, typed, goldFor, roll.damage, undefined, level!.words, Math.random, splashRadius, roll.crit, berserker ? critPlan.execute : 0, focusBonus(mage?.focus ?? 0));
    battle = result.state;
    if (result.hit) {
      if (coachFirstAnswer) clearAnswerHint();
      answerCount++;
      scholarStreak = Math.min(5, scholarStreak + 1);
      if (hasArtifact(profile, 'scholars-seal') && scholarStreak >= 5) scholarBonusSeconds = 8;
      if (hasArtifact(profile, 'lucky-dice')) nonCritShots = roll.crit ? 0 : Math.min(10, nonCritShots + 1);
      const artifactHits: { enemy: Enemy; killed: boolean }[] = [];
      const chain = (chainDamage: number) => {
        const chained = chainStrike(battle, result.hit!.pos, result.hit!.id, chainDamage, goldFor, undefined, level!.words);
        battle = chained.state;
        artifactHits.push(...chained.hits);
      };
      if (roll.crit && result.killed && hasArtifact(profile, 'executioner-axe')) {
        const spill = Math.floor(Math.max(0, roll.damage - result.hit.lives) / 2);
        if (spill > 0) chain(spill);
      }
      if (answerCount % 8 === 0 && hasArtifact(profile, 'sharp-lens')) chain(1);
      if (answerCount % 6 === 0 && hasArtifact(profile, 'echo-prism')) chain(Math.max(1, Math.round(roll.damage * 0.5)));
      if (answerCount % 10 === 0 && hasArtifact(profile, 'hourglass-dominion')) {
        battle = {
          ...battle,
          enemies: battle.enemies.map((enemy) => isBoss(enemy.type) ? enemy : { ...enemy, stasis: Math.max(2, enemy.stasis ?? 0) }),
          slowTtl: Math.max(battle.slowTtl ?? 0, 2),
          slowFactor: Math.min(battle.slowFactor ?? 1, 0.5),
        };
      }
      profile = applyAnswer(profile, level!, result.hit.word, typed);
      const hits = [...(result.hits ?? []), ...artifactHits];
      if (berserker) {
        fury = critPlan.fury;
        if (critPlan.heal > 0) battle = { ...battle, baseHealth: Math.min(battle.maxHealth, battle.baseHealth + critPlan.heal) };
        if (berserk && Math.random() < cleaveChance(berserk.cleave)) {
          const cleft = cleave(battle, result.hit.pos, result.hit.id, goldFor, undefined, level!.words);
          battle = cleft.state;
          hits.push(...cleft.hits);
        }
      }
      if (mage) {
        if (surged > 0) fury = { ...fury, streak: 0 };
        const follow = mageFollowups(battle, hits, mage, upgradeLevel(profile, 'mage-power'), goldFor, undefined, level!.words);
        battle = follow.state;
        hits.push(...follow.hits);
      }
      settleKills(hits, 1, roll.crit);
      return;
    }
    const taken = takePickup(battle, ME, typed);
    if (taken && taken.pickup.kind === 'harvester') {
      const slot = freeSlot(taken.state.harvesters ?? [], harvesterCount);
      battle = slot === null ? taken.state : { ...taken.state, harvesters: [...(taken.state.harvesters ?? []), sendHarvester(harvesterLevels, world, slot, taken.state.fields ?? [])] };
      return;
    }
    if (taken) {
      battle = activatePickup(taken.state, taken.pickup, freezeFor, { amount: healAmount(upgradeLevel(profile, 'healer-power')), levels: loadoutOf(profile).healerBuffs }, { levels: loadoutOf(profile).chrono, tank, tauntLevel: upgradeLevel(profile, 'tank-power') });
      const cast = mage ? castMage(battle, taken.pickup.kind, mage, goldFor, undefined, level!.words) : null;
      if (cast) {
        battle = cast.state;
        settleKills(cast.hits);
        return;
      }
      if (taken.pickup.kind === 'whirlwind') {
        const swung = swing(battle, 2, swingDamage(damage, upgradeLevel(profile, 'double-swing')), (g) => goldForKill(profile, g, settings.goldMultiplier), undefined, level!.words);
        battle = swung.state;
        settleKills(swung.hits);
      } else if (taken.pickup.kind === 'rampage') {
        fury = { ...fury, rampage: rampageShots(berserkLevelsOf(profile).rampage) };
      } else if (taken.pickup.kind === 'quake') {
        const shaken = quake(battle, quakeDistance(tank?.quake ?? 0), goldFor, undefined, level!.words);
        battle = shaken.state;
        settleKills(shaken.hits);
      } else if (taken.pickup.kind === 'bloodbath') {
        const bathed = bloodbath(battle, goldFor, undefined, level!.words);
        battle = bathed.state;
        settleKills(bathed.hits);
      }
      return;
    }
    if (typed) {
      fury = { ...fury, streak: 0 };
      scholarStreak = 0;
      scholarBonusSeconds = 0;
      run.wrongEntries++;
      battle = fireMiss(battle);
    }
  }

  /** Rewards the kills among `hits` (gold, exp, drops, drain) and ends the level when its goal is met. `share` scales the rewards (harvester turret kills pay half and give no word credit). */
  function settleKills(hits: { enemy: Enemy; killed: boolean }[], share = 1, critical = false): void {
    {
      for (const { enemy, killed } of hits) {
        if (!killed) continue;
        if (share === 1) fury = { ...fury, streak: fury.streak + 1 };
        if (share === 1 && profile.playerClass === 'chronomancer') battle = bankTime(battle, 1, upgradeLevel(profile, 'chrono-bank'));
        if (share === 1 && profile.playerClass === 'berserker') {
          const drained = drainHeal(drainCarry, enemy.maxLives, upgradeLevel(profile, 'drain'));
          drainCarry = drained.carry;
          if (drained.heal > 0) battle = { ...battle, baseHealth: Math.min(battle.maxHealth, battle.baseHealth + drained.heal) };
        }
        const gold = share === 1 ? goldForKill(profile, ENEMY_GOLD[enemy.type], settings.goldMultiplier) : Math.max(1, Math.round(goldForKill(profile, ENEMY_GOLD[enemy.type], settings.goldMultiplier) * share));
        const scholarBonus = scholarBonusSeconds > 0 && hasArtifact(profile, 'scholars-seal') ? 1.2 : 1;
        const exp = share === 1 ? Math.round(ENEMY_EXP[enemy.type] * scholarBonus) : Math.max(1, Math.round(ENEMY_EXP[enemy.type] * scholarBonus * share));
        profile = addGold(profile, gold);
        killGold += gold;
        profile = addExp(profile, exp);
        killExp += exp;
        if (!isSummoned(enemy.type)) profile = recordQuestEvent(profile, { kind: 'kill', enemyType: enemy.type });
        if (isBoss(enemy.type)) bossesDefeated++;
        if (critical && hasArtifact(profile, 'rabbit-foot') && critHealCooldown <= 0 && battle.baseHealth < battle.maxHealth) {
          battle = { ...battle, baseHealth: Math.min(battle.maxHealth, battle.baseHealth + 1) };
          critHealCooldown = 15;
        }
        if (share === 1 && !isSummoned(enemy.type)) {
          sessionMastered.push(enemy.word.id);
          recordKill(run, enemy.word);
        }
        if (share === 1 && !isSummoned(enemy.type) && !isBoss(enemy.type) && !droppedArtifact) {
          const common = dropArtifact(profile, Math.random, 'common');
          if (common) {
            profile = common.profile;
            showArtifactDrop(common.artifact, enemy);
          }
        }
      }
      void repo.save(profile);
      const bossKill = hits.find(({ enemy, killed }) => killed && isBoss(enemy.type));
      if (bossKill) {
        const drop = bossKill.enemy.type === 'raid'
          ? dropArtifact(profile, Math.random, 'mythic') ?? dropArtifact(profile, Math.random, 'epic')
          : dropArtifact(profile, Math.random, 'boss');
        if (drop) {
          profile = drop.profile;
          showArtifactDrop(drop.artifact, bossKill.enemy);
        }
        void repo.save(profile);
        if (allBossesSlain(battle, settings)) void finish('Boss defeated! Level complete!', true);
      } else if (!settings.boss && sessionMastered.length >= enemyQuota(settings.level, level!.words.length)) void finish('Level complete!', true);
    }
  }

  const renderFrame = (now: number) => renderWorld(canvas, world, {
    battle,
    typed,
    gold: profile.gold,
    houses: upgradeLevel(profile, 'houses'),
    refinery: upgradeLevel(profile, 'refinery'),
    wall: upgradeLevel(profile, 'wall'),
    laser: upgradeLevel(profile, 'laser'),
    factory: upgradeLevel(profile, 'factory'),
    harvesterLevel: harvesterCount,
    artifacts: equippedArtifacts(profile),
    playerLabel: playerBaseLabel(profile),
    ...(profile.id !== PLAYER_ID ? { avatar: avatarOf(profile) } : {}),
    time: now / 1000,
  });

  const tick = (now: number) => {
    const realDt = Math.min((now - last) / 1000, 0.1);
    const dt = realDt * speed;
    last = now;
    if (pendingFinish) {
      pendingFinish.remaining -= dt;
      battle = { ...battle, popups: battle.popups.map((popup) => ({ ...popup, ttl: popup.ttl - dt })).filter((popup) => popup.ttl > 0) };
      renderFrame(now);
      if (pendingFinish.remaining <= 0) {
        const { message, won } = pendingFinish;
        pendingFinish = null;
        void finishImmediately(message, won);
        return;
      }
      frame = requestAnimationFrame(tick);
      return;
    }
    run.seconds += realDt;
    scholarBonusSeconds = Math.max(0, scholarBonusSeconds - dt);
    critHealCooldown = Math.max(0, critHealCooldown - dt);
    const spread = (side: number, other: number) => Math.min(MAX_FIELD_STRETCH, Math.max(1, side / other));
    battle = stepBattle(battle, dt, level, sessionMastered, world, Math.random, upgradeLevel(profile, 'wall'), settings, {
      spawnStretch: { x: spread(canvas.clientWidth, canvas.clientHeight), y: spread(canvas.clientHeight, canvas.clientWidth) },
      ...(tank ? { tauntBlock: bulwarkChance(tank.bulwark) } : {}),
    });
    if (tank) {
      const revived = lastBreath(battle.baseHealth, tank.unbreakable, breathSpent, battle.landed);
      if (revived !== null) {
        breathSpent = true;
        battle = { ...battle, baseHealth: Math.min(battle.maxHealth, revived) };
      }
      for (const _ of battle.landed) {
        if (Math.random() >= retaliateChance(tank.retaliate)) continue;
        const struck = strike(battle, 2, 1, { x: 0, y: 0 }, (g) => goldForKill(profile, g, settings.goldMultiplier), undefined, level!.words);
        battle = struck.state;
        settleKills(struck.hits);
      }
    }
    if (isDefeated(battle) && hasArtifact(profile, 'phoenix-heart') && !phoenixHeartUsed) {
      phoenixHeartUsed = true;
      battle = {
        ...battle,
        baseHealth: 1,
        freeze: Math.max(battle.freeze, 2),
        popups: [...battle.popups, { pos: { x: 0, y: -world.base.wallRadius - 10 }, amount: 0, label: 'Phoenix heart!', ttl: 2 }],
      };
    }
    for (const e of battle.landed) if (!isSummoned(e.type)) recordMiss(run, e.word);
    if (battle.landed.length > 0) fury = { ...fury, streak: 0 };
    battle = stepWorm(battle, dt, level, Math.random, hasArtifact(profile, 'worm-ward') && !wormWardUsed ? 2 : 0);
    if (battle.worm?.ttl && battle.worm.ttl > 0 && hasArtifact(profile, 'worm-ward')) wormWardUsed = true;
    if (hasArtifact(profile, 'sandglass')) {
      sandglassClock -= dt;
      if (sandglassClock <= 0) {
        sandglassClock += 30;
        battle = { ...battle, slowTtl: Math.max(battle.slowTtl ?? 0, 2), slowFactor: Math.min(battle.slowFactor ?? 1, 0.5) };
      }
    }
    if (battle.turretKills) settleKills(battle.turretKills.map((enemy) => ({ enemy, killed: true })), 0.5);
    battle = stepPickups(battle, dt, level, harvesterCount > 0 && (battle.fields?.length ?? 0) > 0 && freeSlot(battle.harvesters ?? [], harvesterCount) !== null ? [...pickupSpecs, { owner: ME, kind: 'harvester' }] : pickupSpecs);
    if (battle.harvested) {
      const deliveryGold = Math.round(battle.harvested * spiceDeliveryMultiplier(profile));
      profile = addGold(profile, deliveryGold);
      harvesterEarned += deliveryGold;
    }
    const seen = markEnemiesSeen(profile, battle.enemies.map((e) => e.type));
    if (seen !== profile) {
      profile = seen;
      void repo.save(profile);
    }
    factoryClock += dt;
    if (harvesterCount > 0) {
      fieldClock += dt;
      if (fieldClock >= NEW_FIELD_SECONDS) {
        fieldClock -= NEW_FIELD_SECONDS;
        battle = { ...battle, fields: [...(battle.fields ?? []), spawnSpiceField(battle.fields ?? [], settings.level)] };
      }
    }
    while (factoryClock >= FACTORY_SECONDS) {
      factoryClock -= FACTORY_SECONDS;
      factoryPayoutCount++;
      const gold = factoryPayout(profile, factoryPayoutCount);
      profile = addGold(profile, gold);
      factoryEarned += gold;
    }
    if (coachFirstAnswer) {
      idleHintSeconds = typed ? 0 : idleHintSeconds + dt;
      hud.textContent = idleHintSeconds >= 6
        ? 'Hint: read the word above an enemy, type its translation below your base, then press Enter.'
        : 'Read the word above an enemy and type its translation below your base.';
    } else {
      hud.textContent = 'Esc to pause';
    }
    updateAbilities(abilityStatuses(battle, ME, abilityKinds));
    killCount.textContent = `${settings.boss ? 0 : sessionMastered.length}/${totalEnemies}`;
    renderFrame(now);
    if (isDefeated(battle)) {
      void finish('The base has fallen!');
      if (pendingFinish) frame = requestAnimationFrame(tick);
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  root.querySelector('#abandon')!.addEventListener('click', () => {
    stop();
    void repo.save(profile);
    void showWeekSelect(profile, level.worldId);
  });
  root.querySelector('#resume')!.addEventListener('click', togglePause);
  canvas.addEventListener('pointerdown', (ev) => {
    if (paused || pendingFinish) return;
    const hit = cloudHit(battle, canvasToWorld(canvas, world.size, ev.clientX, ev.clientY));
    if (!hit) return;
    const clicked = clickCloudWord(battle, hit.enemyId, hit.index);
    battle = clicked.state;
    if (clicked.result === 'bad') battle = { ...battle, baseHealth: battle.baseHealth - 1 };
  });
  document.addEventListener('keydown', onKey);
  attachTouchInput(root.querySelector<HTMLElement>('.battle')!, {
    onText: (text) => {
      if (!paused && !pendingFinish) typed = text;
    },
    onSubmit: () => {
      if (!paused) submit();
    },
    onPause: togglePause,
  });
  if (coachFirstAnswer) root.querySelector<HTMLInputElement>('.touch-input')?.setAttribute('placeholder', 'Translate the enemy word, then Enter');
  frame = requestAnimationFrame(tick);
}

export async function showLevelComplete(profile: PlayerProfile, levelId: string, difficulty: number, summary: RunSummary): Promise<void> {
  const level = await getLevel(levelId);
  if (!level) return;
  await useWorldTheme(level.worldId);
  const { stats } = summary;
  const minutes = Math.floor(stats.seconds / 60);
  const seconds = Math.round(stats.seconds % 60);
  const total = summary.killGold + summary.factoryGold + (summary.harvesterGold ?? 0) + summary.interest + (summary.firstClearGold ?? 0);
  const rows: [string, string][] = [
    ['Enemies destroyed', String(stats.kills)],
    ['Enemies that reached the wall', String(stats.misses)],
    ['Wrong entries', String(stats.wrongEntries)],
    ['Accuracy', `${Math.round(accuracy(stats) * 100)}%`],
    ['Time', `${minutes}:${String(seconds).padStart(2, '0')}`],
    ['Gold from kills', String(summary.killGold)],
    ['Gold from factory', String(summary.factoryGold)],
    ...(summary.harvesterGold ? [['Gold from harvester', String(summary.harvesterGold)] as [string, string]] : []),
    ['Bank interest', String(summary.interest)],
    ...(summary.firstClearGold ? [['First-clear bonus', String(summary.firstClearGold)] as [string, string]] : []),
    ['Experience', `+${summary.killExp ?? 0} · level ${playerLevel(profile)}`],
  ];
  const list = await levels.list();
  const index = list.findIndex((l) => l.id === levelId);
  const nextLevel = difficulty >= MAX_DIFFICULTY ? list[index + 1] : undefined;
  const canContinue = difficulty < MAX_DIFFICULTY || nextLevel !== undefined;

  root.innerHTML = `<div class="screen level-complete-details"><h1>Level complete!</h1><p></p><table class="stats"></table>
    <p class="gold total"><span class="coin"></span>+${total} gold</p>
    <p class="artifact-drop" hidden></p>
    <div><button id="menu">Menu</button> <button id="upgrades">Upgrades</button> <button id="next"${canContinue ? '' : ' disabled'}>Next</button></div></div>`;
  root.querySelector('p')!.textContent = `${level.name} · difficulty ${difficulty}`;
  if (summary.artifact) {
    const drop = root.querySelector<HTMLElement>('.artifact-drop')!;
    drop.hidden = false;
    const tier = artifactTier(summary.artifact);
    drop.classList.add(tier);
    const source = tier === 'mythic' ? 'The raid boss dropped a MYTHIC' : tier === 'epic' ? 'The raid boss dropped an EPIC' : tier === 'common' ? 'An enemy dropped a common' : 'The boss dropped an';
    drop.textContent = `${source} artifact: ${summary.artifact.icon} ${summary.artifact.name}! ${summary.artifact.description}`;
  }
  const table = root.querySelector('table')!;
  for (const [label, value] of rows) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td></td><td></td>';
    tr.children[0]!.textContent = label;
    tr.children[1]!.textContent = value;
    table.append(tr);
  }
  root.querySelector('#menu')!.addEventListener('click', () => void showIntro(profile));
  root.querySelector('#upgrades')!.addEventListener('click', () => showUpgrade(profile, () => void showLevelComplete(profile, levelId, difficulty, summary)));
  root.querySelector('#next')!.addEventListener('click', () => {
    if (difficulty < MAX_DIFFICULTY) void startLevel(profile, levelId, difficulty + 1);
    else if (nextLevel) void startLevel(profile, nextLevel.id, 1);
  });
}
