import { activatePickup, pickupKindFor, stepPickups, takePickup, type PickupSpec } from './core/abilities';
import { accuracy, commitRun, emptyRun, hardestWords, recordKill, recordMiss, type RunStats } from './core/stats';
import { addGold, applyAnswer, availableWorldIds, createProfile, findContinueLevelId } from './core/game';
import { allBossesSlain, clickCloudWord, cloudHit, createBattle, ENEMY_GOLD, enemyTypesAt, fire, fireMiss, isBoss, isDefeated, isSummoned, stepBattle, type EnemyType } from './core/battle';
import { bossLivesFor, difficultySettings, enemyQuota, MAX_DIFFICULTY, unlockedDifficulty } from './core/difficulty';
import { ENEMY_INFO, enemyStats, markEnemiesSeen } from './core/enemies';
import type { PlayerProfile } from './core/types';
import { cleanText, draftOf, formatWordLines, MAX_TEXT, MAX_WORLD_NAME, parseWordLines, THEME_PRESETS, WORLD_ICONS, worldDraftError, type LevelDraft, type WorldDraft } from './core/customWorlds';
import { inDirection } from './core/levelDirection';
import { createWorld } from './core/world';
import {
  ARTIFACTS,
  dropArtifact,
  equippedArtifacts,
  type ArtifactDef,
  MAX_ACTIVE_ARTIFACTS,
  toggleArtifact,
  buyUpgrade,
  chooseClass,
  unlearnClass,
  CLASS_COST,
  CLASSES,
  FACTORY_SECONDS,
  factoryGold,
  freezeSeconds,
  goldForKill,
  interestOn,
  interestRate,
  laserDamage,
  mageAreaRadius,
  classOwning,
  rollCrit,
  maxLives,
  nextUpgradeCost,
  UPGRADE_SECTIONS,
  UPGRADES,
  upgradeLevel,
  upgradePercent,
} from './core/upgrades';
import { LocalStoragePlayerRepository } from './storage/localStoragePlayerRepository';
import { WorldCatalog } from './levels/worldCatalog';
import { httpServerUrl } from './net/client';
import { AccountSyncRepository, fetchHighscores, fetchUsers, forgetCredentials, loginAccount, readCredentials, rememberCredentials, resetUserPassword, giveUserGold, type AdminUser } from './storage/accountSync';
import { canvasToWorld, drawEnemyIcon, drawUpgradeIcon, INTRO_SHOT_CYCLE, renderIntro, renderWorld, setGroundTheme, type IntroScene } from './ui/worldRenderer';
import { showMultiplayer } from './ui/multiplayerScreens';
import { iconHtml, worldIconHtml } from './ui/worldIcons';
import { AVATARS, avatarOf } from './ui/avatars';
import { skullSvg } from './ui/skullIcons';
import { attachTouchInput } from './ui/touchInput';

const PLAYER_ID = 'local-player';
/** Owner id for the single player's class pickups. */
const ME = 'me';
const ADMIN_NAME = 'Supermagnus';
const DEV_KEY = 'word-invasion:dev';
/** The admin's Dev tickbox lets them play any difficulty. */
function devMode(profile: PlayerProfile): boolean {
  return profile.id === `user:${ADMIN_NAME.toLowerCase()}` && window.localStorage.getItem(DEV_KEY) === '1';
}
function playableDifficulty(profile: PlayerProfile, cleared: number): number {
  return devMode(profile) ? MAX_DIFFICULTY : unlockedDifficulty(cleared);
}
const LAST_USER_KEY = 'word-invasion:last-user';
const SELECTED_WORLD_KEY = 'word-invasion:selected-world';
/** How far a tall or wide screen may stretch the battlefield beyond the square. */
const MAX_FIELD_STRETCH = 2.2;
const localRepo = new LocalStoragePlayerRepository(window.localStorage);
const repo = new AccountSyncRepository(localRepo, window.localStorage, httpServerUrl());
const levels = new WorldCatalog(httpServerUrl());
levels.adminCredentials = () => {
  const credentials = readCredentials(window.localStorage);
  return credentials && credentials.name.toLowerCase() === ADMIN_NAME.toLowerCase() ? credentials : null;
};
const world = createWorld();
const root = document.getElementById('app')!;
document.querySelector('#footer .version')!.textContent = __APP_VERSION__;
let selectedWorldId = window.localStorage.getItem(SELECTED_WORLD_KEY) ?? '';
/** Difficulty picked per level on the week list; defaults to the highest unlocked. */
const selectedDifficulty = new Map<string, number>();

const CANVAS_HTML = '<canvas></canvas>';

/** Gives menus and the field the look of a world; no world means the default desert. */
async function useWorldTheme(worldId?: string): Promise<void> {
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

async function useLevelTheme(levelId?: string): Promise<void> {
  await useWorldTheme(levelId ? (await levels.get(levelId))?.worldId : undefined);
}

const DIRECTION_KEY = 'word-invasion:reverse';
const isReversed = (): boolean => window.localStorage.getItem(DIRECTION_KEY) === '1';

/** Loads a level in the translation direction the player has chosen. */
async function getLevel(levelId: string) {
  const level = await levels.get(levelId);
  return level && inDirection(level, isReversed());
}

async function startLevel(profile: PlayerProfile, levelId: string, difficulty = 1): Promise<void> {
  const level = await getLevel(levelId);
  if (!level) return;
  await useWorldTheme(level.worldId);
  root.innerHTML = `<div class="screen"><h1></h1><p></p><button id="direction" title="Switch translation direction"></button><ul id="words" class="wordlist"></ul><div><button id="back">Back</button> <button id="defend">Defend</button></div></div>`;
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

interface RunSummary {
  stats: RunStats;
  killGold: number;
  factoryGold: number;
  interest: number;
  artifact?: ArtifactDef;
}

async function runLevel(initial: PlayerProfile, levelId: string, difficulty = 1): Promise<void> {
  const level = await getLevel(levelId);
  if (!level) return;
  await useWorldTheme(level.worldId);

  const settings = difficultySettings(difficulty);
  let profile = initial;
  let battle = createBattle(maxLives(profile));
  let typed = '';
  // Words destroyed in this run; kept separate so a completed level can be replayed.
  const sessionMastered: string[] = [];
  const run = emptyRun();
  let killGold = 0;
  let factoryEarned = 0;
  let droppedArtifact: ArtifactDef | undefined;
  let factoryClock = 0;
  const pickupSpecs: PickupSpec[] = [];
  const kind = pickupKindFor(profile.playerClass);
  if (kind) pickupSpecs.push({ owner: ME, kind });
  const damage = laserDamage(profile);
  const freezeFor = freezeSeconds(profile.playerClass === 'chronomancer' ? upgradeLevel(profile, 'chrono-power') : 0);
  let last = performance.now();
  let frame = 0;

  root.innerHTML = `<div class="battle">${CANVAS_HTML}<div class="game-title"><span class="game-title-brand">Word Invasion</span>:<span class="game-title-level"></span><span class="game-title-skull"></span></div><div class="kill-count"></div><p id="hud" class="hint"></p><div id="paused" class="paused" hidden>Paused<div class="pause-menu"><button id="resume">Resume</button><button id="abandon">Abandon base</button></div></div></div>`;
  const worldName = (await levels.listWorlds()).find((w) => w.id === level.worldId)?.name ?? level.worldId;
  root.querySelector('.game-title-level')!.textContent = `${worldName} – ${level.name} –`;
  const titleSkull = root.querySelector<HTMLElement>('.game-title-skull')!;
  titleSkull.title = `Difficulty ${settings.level}`;
  titleSkull.innerHTML = skullSvg(settings.level);
  const canvas = root.querySelector('canvas')!;
  const hud = root.querySelector('#hud')!;
  const killCount = root.querySelector('.kill-count')!;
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

  const finish = async (message: string, won = false) => {
    stop();
    profile = commitRun(profile, levelId, level.words, run, won);
    let interest = 0;
    if (won) {
      const cleared = Math.max(profile.difficultyCleared[levelId] ?? 0, settings.level);
      interest = interestOn(profile, killGold + factoryEarned);
      profile = { ...profile, gold: profile.gold + interest, difficultyCleared: { ...profile.difficultyCleared, [levelId]: cleared } };
    }
    await repo.save(profile);
    if (won) {
      void showLevelComplete(profile, levelId, settings.level, { stats: run, killGold, factoryGold: factoryEarned, interest, ...(droppedArtifact ? { artifact: droppedArtifact } : {}) });
      return;
    }
    root.innerHTML = `<div class="screen"><h1>${level.name}</h1><p>${message}</p><div><button id="again">Play again</button> <button id="back">Back</button></div></div>`;
    root.querySelector('#again')!.addEventListener('click', () => void startLevel(profile, levelId, settings.level));
    root.querySelector('#back')!.addEventListener('click', () => void showWeekSelect(profile, level.worldId));
  };

  function onKey(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') {
      togglePause();
      e.preventDefault();
      return;
    }
    if (paused) return;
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
    const splashRadius = profile.playerClass === 'mage' ? mageAreaRadius(upgradeLevel(profile, 'mage-power')) : 0;
    const shot = profile.playerClass === 'berserker' ? rollCrit(damage, upgradeLevel(profile, 'crit-chance'), upgradeLevel(profile, 'crit-damage')).damage : damage;
    const result = fire(battle, typed, (g) => goldForKill(profile, g, settings.goldMultiplier), shot, undefined, level!.words, Math.random, splashRadius);
    battle = result.state;
    if (result.hit) {
      profile = applyAnswer(profile, level!, result.hit.word, typed);
      for (const { enemy, killed } of result.hits ?? []) {
        if (!killed) continue;
        const gold = goldForKill(profile, ENEMY_GOLD[enemy.type], settings.goldMultiplier);
        profile = addGold(profile, gold);
        killGold += gold;
        if (!isSummoned(enemy.type)) {
          sessionMastered.push(enemy.word.id);
          recordKill(run, enemy.word);
        }
        if (!isSummoned(enemy.type) && !isBoss(enemy.type) && !droppedArtifact) {
          const common = dropArtifact(profile, Math.random, 'common');
          if (common) {
            profile = common.profile;
            droppedArtifact = common.artifact;
          }
        }
      }
      void repo.save(profile);
      const bossKill = result.hits?.find(({ enemy, killed }) => killed && isBoss(enemy.type));
      if (bossKill) {
        const drop = dropArtifact(profile, Math.random, bossKill.enemy.type === 'raid' ? 'epic' : 'boss');
        if (drop) {
          profile = drop.profile;
          droppedArtifact = drop.artifact;
        }
        void repo.save(profile);
        if (allBossesSlain(battle, settings)) void finish('Boss defeated! Level complete!', true);
      } else if (!settings.boss && sessionMastered.length >= enemyQuota(settings.level, level!.words.length)) void finish('Level complete!', true);
      return;
    }
    const taken = takePickup(battle, ME, typed);
    if (taken) {
      battle = activatePickup(taken.state, taken.pickup, freezeFor);
      return;
    }
    if (typed) {
      run.wrongEntries++;
      battle = fireMiss(battle);
    }
  }

  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    run.seconds += dt;
    const spread = (side: number, other: number) => Math.min(MAX_FIELD_STRETCH, Math.max(1, side / other));
    battle = stepBattle(battle, dt, level, sessionMastered, world, Math.random, upgradeLevel(profile, 'wall'), settings, {
      spawnStretch: { x: spread(canvas.clientWidth, canvas.clientHeight), y: spread(canvas.clientHeight, canvas.clientWidth) },
    });
    for (const e of battle.landed) if (!isSummoned(e.type)) recordMiss(run, e.word);
    battle = stepPickups(battle, dt, level, pickupSpecs);
    const seen = markEnemiesSeen(profile, battle.enemies.map((e) => e.type));
    if (seen !== profile) {
      profile = seen;
      void repo.save(profile);
    }
    factoryClock += dt;
    while (factoryClock >= FACTORY_SECONDS) {
      factoryClock -= FACTORY_SECONDS;
      const gold = factoryGold(profile);
      profile = addGold(profile, gold);
      factoryEarned += gold;
    }
    hud.textContent = 'Esc to pause';
    killCount.textContent = `${settings.boss ? 0 : sessionMastered.length}/${totalEnemies}`;
    renderWorld(canvas, world, {
      battle,
      typed,
      gold: profile.gold,
      houses: upgradeLevel(profile, 'houses'),
      refinery: upgradeLevel(profile, 'refinery'),
      wall: upgradeLevel(profile, 'wall'),
      laser: upgradeLevel(profile, 'laser'),
      factory: upgradeLevel(profile, 'factory'),
      artifacts: equippedArtifacts(profile),
      ...(profile.id !== PLAYER_ID ? { avatar: avatarOf(profile) } : {}),
      time: now / 1000,
    });
    if (isDefeated(battle)) {
      void finish('The base has fallen!');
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
    if (paused) return;
    const hit = cloudHit(battle, canvasToWorld(canvas, world.size, ev.clientX, ev.clientY));
    if (!hit) return;
    const clicked = clickCloudWord(battle, hit.enemyId, hit.index);
    battle = clicked.state;
    if (clicked.result === 'bad') battle = { ...battle, baseHealth: battle.baseHealth - 1 };
  });
  document.addEventListener('keydown', onKey);
  attachTouchInput(root.querySelector<HTMLElement>('.battle')!, {
    onText: (text) => {
      if (!paused) typed = text;
    },
    onSubmit: () => {
      if (!paused) submit();
    },
    onPause: togglePause,
  });
  frame = requestAnimationFrame(tick);
}

async function showLevelComplete(profile: PlayerProfile, levelId: string, difficulty: number, summary: RunSummary): Promise<void> {
  const level = await getLevel(levelId);
  if (!level) return;
  await useWorldTheme(level.worldId);
  const { stats } = summary;
  const minutes = Math.floor(stats.seconds / 60);
  const seconds = Math.round(stats.seconds % 60);
  const total = summary.killGold + summary.factoryGold + summary.interest;
  const rows: [string, string][] = [
    ['Enemies destroyed', String(stats.kills)],
    ['Enemies that reached the wall', String(stats.misses)],
    ['Wrong entries', String(stats.wrongEntries)],
    ['Accuracy', `${Math.round(accuracy(stats) * 100)}%`],
    ['Time', `${minutes}:${String(seconds).padStart(2, '0')}`],
    ['Gold from kills', String(summary.killGold)],
    ['Gold from factory', String(summary.factoryGold)],
    ['Bank interest', String(summary.interest)],
  ];
  const list = await levels.list();
  const index = list.findIndex((l) => l.id === levelId);
  const nextLevel = difficulty >= MAX_DIFFICULTY ? list[index + 1] : undefined;
  const canContinue = difficulty < MAX_DIFFICULTY || nextLevel !== undefined;

  root.innerHTML = `<div class="screen"><h1>Level complete!</h1><p></p><table class="stats"></table>
    <p class="gold total"><span class="coin"></span>+${total} gold</p>
    <p class="artifact-drop" hidden></p>
    <div><button id="menu">Menu</button> <button id="upgrades">Upgrades</button> <button id="next"${canContinue ? '' : ' disabled'}>Next</button></div></div>`;
  root.querySelector('p')!.textContent = `${level.name} · difficulty ${difficulty}`;
  if (summary.artifact) {
    const drop = root.querySelector<HTMLElement>('.artifact-drop')!;
    drop.hidden = false;
    drop.classList.toggle('epic', !!summary.artifact.epic);
    drop.classList.toggle('common', !!summary.artifact.common);
    const source = summary.artifact.epic ? 'The raid boss dropped an EPIC' : summary.artifact.common ? 'An enemy dropped a common' : 'The boss dropped an';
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

function introScene(profile: PlayerProfile, time: number, enemies: boolean): IntroScene {
  return {
    time,
    enemies,
    houses: upgradeLevel(profile, 'houses'),
    wall: upgradeLevel(profile, 'wall'),
    laser: upgradeLevel(profile, 'laser'),
    refinery: upgradeLevel(profile, 'refinery'),
    factory: upgradeLevel(profile, 'factory'),
    bank: upgradeLevel(profile, 'bank'),
    missile: upgradeLevel(profile, 'missile-deck'),
    artifacts: equippedArtifacts(profile),
    ...(profile.id !== PLAYER_ID ? { avatar: avatarOf(profile) } : {}),
  };
}

/** Shows the player's base behind the menu screen currently in `root`, without enemies. */
function showBaseBehind(profile: PlayerProfile): void {
  const screen = root.querySelector<HTMLElement>('.screen');
  if (!screen || root.querySelector('.battle > canvas')) return;
  const wrap = document.createElement('div');
  wrap.className = 'battle';
  const canvas = document.createElement('canvas');
  screen.replaceWith(wrap);
  wrap.append(canvas, screen);
  screen.classList.add('over-base');
  const animate = () => {
    if (!canvas.isConnected) return;
    renderIntro(canvas, world, introScene(profile, performance.now() / 1000, false));
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
}

async function showIntro(profile: PlayerProfile): Promise<void> {
  const worlds = await levels.listWorlds();
  const allLevels = await levels.list();
  const availableIds = availableWorldIds(profile, worlds, allLevels);
  const availableWorlds = worlds.filter((w) => availableIds.includes(w.id));
  if (!availableIds.includes(selectedWorldId)) selectedWorldId = availableIds[0] ?? '';
  if (selectedWorldId) await useWorldTheme(selectedWorldId);
  else await useWorldTheme();
  window.localStorage.setItem(SELECTED_WORLD_KEY, selectedWorldId);
  const list = allLevels.filter((l) => availableIds.includes(l.worldId));
  const worldLevels = list.filter((l) => l.worldId === selectedWorldId);
  // The first level not yet completed in the selected world, else the first one with a harder difficulty left to beat.
  const continueId = findContinueLevelId(profile, worldLevels) ?? worldLevels.find((l) => (profile.difficultyCleared[l.id] ?? 0) < MAX_DIFFICULTY)?.id;
  root.innerHTML = `<div class="battle">${CANVAS_HTML}<div class="screen intro"><h1>Word Invasion</h1>
    <button id="continue">Continue</button>
    <div class="level-select-row">
      <div class="world-picker">
        <button id="world-toggle" class="world-select-toggle" type="button" aria-label="Select world" aria-expanded="false"></button>
        <div id="world-options" class="world-options" role="group" aria-label="Select a world" hidden></div>
      </div>
      <button id="select">Level select</button>
    </div>
    <button id="multiplayer">Multiplayer</button>
    <button id="upgrade">Upgrade <span class="upgrade-percent">${upgradePercent(profile)}%</span> <span class="gold"><span class="coin"></span>${profile.gold}</span></button>
    <p id="note"></p>
  </div><button id="bestiary" class="corner-btn" type="button" title="Enemies" aria-label="Enemies">👾</button><div class="account"><button id="stats" type="button" title="Statistics" aria-label="Statistics"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 17V9h4v8zM8 17V3h4v14zM13 17v-6h4v6z" fill="currentColor"/></svg></button><button id="highscores" type="button" title="Highscores" aria-label="Highscores">🏆</button><span class="account-slot"></span></div></div>`;
  renderAccount(root.querySelector<HTMLElement>('.account-slot')!, profile);

  const canvas = root.querySelector('canvas')!;
  root.querySelector<HTMLElement>('h1')!.style.animationDuration = `${INTRO_SHOT_CYCLE}s`;
  const start = performance.now();
  const animate = () => {
    if (!canvas.isConnected) return;
    renderIntro(canvas, world, introScene(profile, (performance.now() - start) / 1000, true));
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);

  const cont = root.querySelector<HTMLButtonElement>('#continue')!;
  if (continueId) {
    const next = list.find((l) => l.id === continueId);
    const difficulty = unlockedDifficulty(profile.difficultyCleared[continueId] ?? 0);
    if (next) {
      const [title, ...rest] = next.name.split(' – ');
      const description = rest.join(' – ');
      cont.textContent = '';
      const top = document.createElement('span');
      top.className = 'continue-title';
      top.textContent = title ?? next.name;
      cont.append(top);
      const play = document.createElement('span');
      play.className = 'continue-play';
      play.setAttribute('aria-hidden', 'true');
      play.textContent = '▶';
      cont.append(play);
      if (description) {
        const sub = document.createElement('span');
        sub.className = 'continue-description';
        sub.textContent = description;
        cont.append(sub);
      }
      cont.title = 'Continue';
      cont.setAttribute('aria-label', `Continue: ${next.name}, difficulty ${difficulty}`);
      const skull = document.createElement('span');
      skull.className = 'continue-skull';
      skull.title = `Difficulty ${difficulty}`;
      skull.innerHTML = skullSvg(difficulty);
      cont.append(skull);
    }
    cont.addEventListener('click', () => void runLevel(profile, continueId, difficulty));
  } else {
    cont.disabled = true;
    root.querySelector('#note')!.textContent = worldLevels.length ? 'Everything in this world is beaten!' : 'No levels in this world.';
  }
  const selectLevel = root.querySelector<HTMLButtonElement>('#select')!;
  const worldToggle = root.querySelector<HTMLButtonElement>('#world-toggle')!;
  const worldOptions = root.querySelector<HTMLElement>('#world-options')!;
  const updateWorldToggle = () => {
    const selected = availableWorlds.find((w) => w.id === selectedWorldId);
    worldToggle.innerHTML = worldIconHtml(selectedWorldId);
    worldToggle.title = selected ? `Selected world: ${selected.name}` : 'No worlds available';
    worldToggle.setAttribute('aria-label', selected ? `Selected world: ${selected.name}. Change world` : 'No worlds available');
    selectLevel.disabled = !selected;
    for (const option of worldOptions.querySelectorAll<HTMLButtonElement>('.world-option[data-world-id]')) {
      option.classList.toggle('selected', option.dataset.worldId === selectedWorldId);
      option.setAttribute('aria-pressed', String(option.dataset.worldId === selectedWorldId));
    }
  };
  for (const { id, name } of availableWorlds) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'world-option';
    option.dataset.worldId = id;
    option.setAttribute('aria-label', name);
    option.setAttribute('aria-pressed', String(id === selectedWorldId));
    const icon = document.createElement('span');
    icon.className = 'world-option-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = worldIconHtml(id);
    const label = document.createElement('span');
    label.className = 'world-option-name';
    label.textContent = name;
    option.append(icon, label);
    option.addEventListener('click', () => {
      selectedWorldId = id;
      window.localStorage.setItem(SELECTED_WORLD_KEY, id);
      // Re-render so Continue points at the new world.
      void showIntro(profile);
    });
    worldOptions.append(option);
  }
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'world-option world-add';
  add.setAttribute(  'aria-label', 'Add or edit worlds');
    add.title = 'Choose which worlds to show, or edit your own';
  add.innerHTML = '<span class="world-option-icon" aria-hidden="true">+</span><span class="world-option-name">Add/Edit</span>';
  add.addEventListener('click', () => void showWorldManager(profile));
  worldOptions.append(add);
  updateWorldToggle();
  worldToggle.addEventListener('click', () => {
    worldOptions.hidden = !worldOptions.hidden;
    worldToggle.setAttribute('aria-expanded', String(!worldOptions.hidden));
  });
  selectLevel.addEventListener('click', () => {
    if (selectedWorldId) void showWeekSelect(profile, selectedWorldId);
  });
  const multiplayerButton = root.querySelector<HTMLButtonElement>('#multiplayer')!;
  if (profile.id === PLAYER_ID) {
    multiplayerButton.disabled = true;
    multiplayerButton.title = 'Log in with a name to play multiplayer';
  }
  multiplayerButton.addEventListener('click', () => {
    let current = profile;
    showMultiplayer({
      useLevelTheme,
      root,
      levels,
      world,
      profile,
      saveProfile: (p) => {
        current = p;
        void repo.save(p);
      },
      exit: () => void showIntro(current),
      showBaseBehind: () => showBaseBehind(current),
      password: () => {
        const credentials = readCredentials(window.localStorage);
        return credentials && credentials.name.toLowerCase() === current.name.toLowerCase() ? credentials.password : undefined;
      },
    });
  });
  root.querySelector('#upgrade')!.addEventListener('click', () => showUpgrade(profile));
  root.querySelector('#stats')!.addEventListener('click', () => void showStatistics(profile));
  root.querySelector('#highscores')!.addEventListener('click', () => void showHighscores(profile));
  if (profile.id === `user:${ADMIN_NAME.toLowerCase()}`) {
    const admin = document.createElement('button');
    admin.id = 'admin';
    admin.type = 'button';
    admin.title = 'Admin';
    admin.setAttribute('aria-label', 'Admin');
    admin.textContent = '🛡';
    admin.addEventListener('click', () => void showAdmin(profile));
    root.querySelector('#highscores')!.after(admin);
  }
  root.querySelector('#bestiary')!.addEventListener('click', () => showBestiary(profile));
}

async function switchPlayer(name: string | null): Promise<void> {
  if (name) window.localStorage.setItem(LAST_USER_KEY, name);
  else window.localStorage.removeItem(LAST_USER_KEY);
  await showIntro(await loadPlayer(name));
}

function renderAccount(box: HTMLElement, profile: PlayerProfile): void {
  if (profile.id !== PLAYER_ID) {
    const wrap = document.createElement('div');
    wrap.className = 'account-menu-wrap';
    const who = document.createElement('button');
    who.className = 'account-name';
    who.setAttribute('aria-expanded', 'false');
    who.title = 'Choose icon or log out';
    who.innerHTML = `<span class="avatar"></span> `;
    who.querySelector('.avatar')!.textContent = avatarOf(profile);
    who.append(profile.name);
    const menu = document.createElement('div');
    menu.className = 'account-menu';
    menu.hidden = true;
    const grid = document.createElement('div');
    grid.className = 'avatar-grid';
    for (const icon of AVATARS) {
      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'avatar-option';
      pick.textContent = icon;
      pick.setAttribute('aria-label', `Icon ${icon}`);
      pick.classList.toggle('selected', icon === avatarOf(profile));
      pick.addEventListener('click', () => {
        const next = { ...profile, avatar: icon };
        void repo.save(next).then(() => showIntro(next));
      });
      grid.append(pick);
    }
    const logout = document.createElement('button');
    logout.type = 'button';
    logout.className = 'account-logout';
    logout.textContent = 'Log out';
    logout.addEventListener('click', () => {
      forgetCredentials(window.localStorage);
      void switchPlayer(null);
    });
    menu.append(grid, logout);
    who.addEventListener('click', () => {
      menu.hidden = !menu.hidden;
      who.setAttribute('aria-expanded', String(!menu.hidden));
    });
    wrap.append(who, menu);
    if (profile.id === `user:${ADMIN_NAME.toLowerCase()}`) {
      const dev = document.createElement('label');
      dev.className = 'dev-toggle';
      const box2 = document.createElement('input');
      box2.type = 'checkbox';
      box2.checked = devMode(profile);
      box2.addEventListener('change', () => {
        window.localStorage.setItem(DEV_KEY, box2.checked ? '1' : '0');
        void showIntro(profile);
      });
      dev.append(box2, ' Dev');
      dev.title = 'Dev mode: play any difficulty';
      wrap.append(dev);
    }
    box.replaceChildren(wrap);
    return;
  }
  const login = document.createElement('button');
  login.textContent = 'Log in';
  login.addEventListener('click', () => {
    const form = document.createElement('form');
    form.className = 'login-form';
    form.innerHTML = '<input class="login-name" maxlength="20" placeholder="Username" aria-label="Username" autocomplete="username"> <input class="login-password" type="password" maxlength="100" placeholder="Password" aria-label="Password" autocomplete="current-password"> <button>OK</button>';
    const status = document.createElement('p');
    status.className = 'login-status';
    status.setAttribute('role', 'status');
    const input = form.querySelector<HTMLInputElement>('.login-name')!;
    const password = form.querySelector<HTMLInputElement>('.login-password')!;
    const submit = form.querySelector('button')!;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name || !password.value) {
        status.textContent = 'Enter a username and a password.';
        return;
      }
      submit.disabled = true;
      status.textContent = 'Logging in…';
      void (async () => {
        const result = await loginAccount(httpServerUrl(), name, password.value);
        if (result.status === 'taken') {
          status.textContent = `The username "${name}" is taken. Wrong password?`;
        } else if (result.status === 'error') {
          status.textContent = result.message;
        } else {
          rememberCredentials(window.localStorage, result.name, result.token);
          const id = `user:${result.name.toLowerCase()}`;
          if (result.profile) await localRepo.save(result.profile);
          else {
            // A brand-new account takes over any progress already saved under this name on this device.
            const existing = await localRepo.load(id);
            if (existing) await repo.save(existing);
          }
          await grantBonus(id, result.name, result.bonusGold);
          if (result.status === 'created') {
            status.textContent = `Account "${result.name}" created! You can log in with it on any device.`;
            await new Promise((resolve) => setTimeout(resolve, 1800));
          }
          await switchPlayer(result.name);
          return;
        }
        submit.disabled = false;
      })();
    });
    form.append(status);
    box.replaceChildren(form);
    input.focus();
  });
  box.replaceChildren(login);
}

function showUpgrade(profile: PlayerProfile, onBack?: () => void, tab = UPGRADE_SECTIONS[0]!.id): void {
  // Buying re-renders the screen; stay where the player was scrolled on the same tab.
  const previous = root.querySelector<HTMLElement>('.screen[data-upgrade-tab]');
  const keepScroll = previous?.dataset.upgradeTab === tab ? previous.scrollTop : 0;
  root.innerHTML = `<div class="screen" data-upgrade-tab="${tab}"><div class="upgrade-head"><h1>Upgrade</h1><div class="upgrade-stats"><span class="gold"><span class="coin"></span>${profile.gold}</span><span class="upgrade-percent">${upgradePercent(profile)}% upgraded</span></div><div class="tabs"></div></div><div id="sections" class="sections"></div><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => (onBack ? onBack() : void showIntro(profile)));
  const tabs = root.querySelector('.tabs')!;
  for (const section of UPGRADE_SECTIONS) {
    const btn = document.createElement('button');
    btn.textContent = section.name;
    btn.className = `tab${section.id === tab ? ' selected' : ''}`;
    btn.addEventListener('click', () => showUpgrade(profile, onBack, section.id));
    tabs.append(btn);
  }
  const sections = root.querySelector('#sections')!;
  const section = UPGRADE_SECTIONS.find((s) => s.id === tab)!;

  const box = document.createElement('div');
  box.className = 'upgrade-section';
  if (section.id === 'artifacts') {
    sections.append(artifactPanel(profile, onBack));
    root.querySelector<HTMLElement>('.screen')!.scrollTop = keepScroll;
    return;
  }
  if (section.id === 'classes') box.append(...classCards(profile, onBack));
  for (const def of UPGRADES.filter((u) => u.sectionId === section.id)) {
    // A class upgrade is only offered to the class it belongs to.
    const owner = classOwning(def.id);
    if (owner && profile.playerClass !== owner.id) continue;
    const level = upgradeLevel(profile, def.id);
    const cost = nextUpgradeCost(def, level);
    const row = document.createElement('div');
    row.className = `upgrade${cost === null ? ' maxed' : profile.gold >= cost ? ' affordable' : ''}`;
    const pills = Array.from({ length: def.maxLevel }, (_, i) => `<span class="pill${i < level ? ' on' : ''}"></span>`).join('');
    row.innerHTML = `<canvas class="icon"></canvas><div class="info"><h3>${def.name} <small>(${level}/${def.maxLevel})</small></h3><p class="desc">${def.description}</p><div class="buyrow"><button class="buy"></button><div class="pills">${pills}</div></div></div>`;
    drawUpgradeIcon(row.querySelector('canvas')!, def.id, level);
    const buy = row.querySelector<HTMLButtonElement>('.buy')!;
    if (cost === null) buy.textContent = 'MAX';
    else buy.innerHTML = `<span class="coin"></span>${cost}`;
    buy.disabled = cost === null || profile.gold < cost;
    if (cost !== null && profile.gold < cost) buy.title = `${cost - profile.gold} more gold needed`;
    buy.addEventListener('click', () => {
      const next = buyUpgrade(profile, def);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, tab);
    });
    box.append(row);
  }
  if (section.id === 'base') {
    const note = document.createElement('p');
    note.className = 'desc';
    const bank = upgradeLevel(profile, 'bank');
    note.textContent = bank > 0 ? `Bank bonus: ${Math.round(interestRate(bank) * 100)}% of the gold you win in a round, paid when you win it.` : '';
    if (note.textContent) box.append(note);
  }
  sections.append(box);
  root.querySelector<HTMLElement>('.screen')!.scrollTop = keepScroll;
}

/** Dense artifact collection: tap an owned tile to equip/unequip it. Artifacts only come from boss drops. */
function artifactPanel(profile: PlayerProfile, onBack?: () => void): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'artifacts';
  const owned = profile.artifacts ?? [];
  const active = profile.activeArtifacts ?? [];
  const slots = Array.from({ length: MAX_ACTIVE_ARTIFACTS }, (_, i) => {
    const def = ARTIFACTS.find((a) => a.id === active[i]);
    return `<span class="slot${def ? ' filled' : ''}    ${def?.epic ? ' epic' : ''}${def?.common ? ' common' : ''}">${def ? def.icon : ''}</span>`;
  }).join('');
      panel.innerHTML = `<div class="artifact-slots"><span>Active ${active.length}/${MAX_ACTIVE_ARTIFACTS}</span>${slots}</div><div class="artifact-grid"></div><p class="desc artifact-detail">Bosses sometimes drop artifacts, and any enemy can very rarely drop a common one. Tap one to equip it.</p>`;
  const grid = panel.querySelector('.artifact-grid')!;
  const detail = panel.querySelector<HTMLElement>('.artifact-detail')!;
  for (const def of ARTIFACTS) {
    const isOwned = owned.includes(def.id);
    const isActive = active.includes(def.id);
    const tile = document.createElement('button');
    tile.className = `artifact${isOwned ? ' owned' : ''}${isActive ? ' active' : ''}${def.epic ? ' epic' : ''}${def.common ? ' common' : ''}`;
    tile.innerHTML = isOwned ? `<span class="a-icon">${def.icon}</span><span class="a-name">${def.name}</span>` : `<span class="a-icon">?</span><span class="a-name">Not found</span>`;
    const text = isOwned ? `${def.name}: ${def.description}${isActive ? ' (equipped)' : ''}` : def.epic ? 'Epic artifact. Only the raid boss (difficulty 10 or 20) can drop it.' : def.common ? 'Common artifact. Any enemy has a tiny chance to drop it.' : 'Not found yet. Defeat a boss for a chance to get it.';
    tile.title = text;
    tile.disabled = !isOwned || (!isActive && active.length >= MAX_ACTIVE_ARTIFACTS);
    tile.addEventListener('mouseenter', () => (detail.textContent = text));
    tile.addEventListener('focus', () => (detail.textContent = text));
    tile.addEventListener('click', () => {
      const next = toggleArtifact(profile, def.id);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, 'artifacts');
    });
    grid.append(tile);
  }
  return panel;
}

/** One card per class; a class is bought once, can be unlearned for free, and relearned for free. */
function classCards(profile: PlayerProfile, onBack?: () => void): HTMLElement[] {
  return CLASSES.map((cls) => {
    const card = document.createElement('div');
    card.className = `upgrade class${profile.playerClass === cls.id ? ' chosen' : ''}`;
    card.innerHTML = `<div class="class-icon"></div><div class="info"><h3></h3><p class="desc"></p><div class="buyrow"><button class="buy"></button></div></div>`;
    card.querySelector('.class-icon')!.textContent = cls.icon;
    card.querySelector('h3')!.textContent = cls.name;
    card.querySelector('.desc')!.textContent = cls.description;
    const buy = card.querySelector<HTMLButtonElement>('.buy')!;
    if (profile.playerClass === cls.id) buy.textContent = 'Unlearn · free';
    else buy.textContent = `Choose · ${CLASS_COST} gold`;
    buy.disabled = profile.playerClass === cls.id ? false : profile.playerClass !== undefined || profile.gold < CLASS_COST;
    buy.addEventListener('click', () => {
      const next = profile.playerClass === cls.id ? unlearnClass(profile) : chooseClass(profile, cls.id);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, 'classes');
    });
    return card;
  });
}

/** Every enemy type; ones the player hasn't met yet are greyed out and can't be opened. */
function showBestiary(profile: PlayerProfile, selected?: EnemyType): void {
  const seen = profile.seenEnemies ?? [];
  root.innerHTML = `<div class="screen"><h1>Enemies</h1><div class="bestiary-grid"></div><div class="bestiary-detail"></div><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  showBaseBehind(profile);
  const grid = root.querySelector('.bestiary-grid')!;
  for (const info of ENEMY_INFO) {
    const known = seen.includes(info.type);
    const tile = document.createElement('button');
    tile.className = `bestiary-tile${known ? '' : ' unseen'}${info.type === selected ? ' selected' : ''}`;
    tile.disabled = !known;
    tile.title = known ? info.name : 'Not seen yet';
    tile.innerHTML = `<canvas></canvas><span></span>`;
    tile.querySelector('span')!.textContent = known ? info.name : '???';
    drawEnemyIcon(tile.querySelector('canvas')!, info.type);
    tile.addEventListener('click', () => showBestiary(profile, info.type));
    grid.append(tile);
  }
  const detail = root.querySelector('.bestiary-detail')!;
  const info = ENEMY_INFO.find((i) => i.type === selected);
  if (!info) {
    detail.innerHTML = '<p class="desc">Select an enemy you have met to see its stats.</p>';
    return;
  }
  detail.innerHTML = `<h2></h2><p class="desc"></p><div class="bestiary-stats"></div>`;
  detail.querySelector('h2')!.textContent = info.name;
  detail.querySelector('.desc')!.textContent = info.description;
  for (const s of enemyStats(info)) {
    const row = document.createElement('div');
    row.innerHTML = `<b></b><span></span>`;
    row.querySelector('b')!.textContent = s.value;
    row.querySelector('span')!.textContent = s.label;
    detail.querySelector('.bestiary-stats')!.append(row);
  }
}

/** Top 10 players: highest difficulty beaten, then upgrade percentage. */
async function showHighscores(profile: PlayerProfile): Promise<void> {
  root.innerHTML = '<div class="screen"><h1>Highscores</h1><p id="hs-status">Loading…</p><table id="hs-table" class="highscores" hidden><thead><tr><th>#</th><th>Player</th><th>Difficulty beaten</th><th>Upgraded</th><th>PvP</th></tr>  </thead><tbody></tbody></table><button id="back">Back</button></div>';
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  showBaseBehind(profile);
  const status = root.querySelector('#hs-status')!;
  try {
    const scores = await fetchHighscores(httpServerUrl());
    if (scores.length === 0) {
      status.textContent = 'No scores yet. Log in to get on the list!';
      return;
    }
    status.remove();
    const table = root.querySelector<HTMLTableElement>('#hs-table')!;
    table.hidden = false;
    scores.forEach((s, i) => {
      const row = table.tBodies[0]!.insertRow();
      row.insertCell().textContent = String(i + 1);
      row.insertCell().textContent = s.name;
      row.insertCell().textContent = s.difficulty > 0 ? String(s.difficulty) : '-';
      row.insertCell().textContent = `${s.upgradePercent}%`;
      row.insertCell().textContent = s.pvpRating === null ? '-' : String(s.pvpRating);
    });
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Could not load the highscores.';
  }
}

/** Admin page: every registered user, each expandable. Passwords are stored hashed, so they cannot be shown. */
async function showAdmin(profile: PlayerProfile): Promise<void> {
  root.innerHTML = '<div class="screen"><h1>Admin</h1><p id="admin-status">Loading users…</p><div id="admin-users" class="admin-users"></div><button id="back">Back</button></div>';
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  const status = root.querySelector('#admin-status')!;
  const credentials = readCredentials(window.localStorage);
  let users: AdminUser[];
  try {
    if (!credentials) throw new Error('Log in again to use the admin page.');
    users = await fetchUsers(httpServerUrl(), credentials);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Could not load the users.';
    return;
  }
  status.textContent = `${users.length} registered user${users.length === 1 ? '' : 's'}`;
  const list = root.querySelector('#admin-users')!;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : 'unknown');
  for (const user of users) {
    const item = document.createElement('div');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'admin-user';
    toggle.textContent = user.name;
    toggle.setAttribute('aria-haspopup', 'dialog');
    const details = document.createElement('table');
    details.className = 'stats';
    const p = user.profile;
    const rows: [string, string][] = [
      ['Registered', when(user.createdAt)],
      ['Last saved', when(user.savedAt)],
      ['Password', 'Hidden (stored hashed); use Reset password'],
      ['Gold', p ? String(p.gold) + (user.pendingGold > 0 ? ` (+${user.pendingGold} waiting)` : '') : user.pendingGold > 0 ? `${user.pendingGold} waiting` : '-'],
      ['Class', p?.playerClass ?? 'none'],
      ['Upgrade levels bought', p ? String(Object.values(p.upgrades ?? {}).reduce((sum, n) => sum + n, 0)) : '-'],
      ['Artifacts', p ? String(p.artifacts?.length ?? 0) : '-'],
      ['Levels played', p ? String(Object.keys(p.progress ?? {}).length) : '-'],
      ['Highest difficulty cleared', p ? String(Math.max(0, ...Object.values(p.difficultyCleared ?? {}))) : '-'],
    ];
    for (const [label, value] of rows) {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.textContent = label;
      const td = document.createElement('td');
      td.textContent = value;
      tr.append(th, td);
      details.append(tr);
    }
    toggle.addEventListener('click', () => dialog.showModal());
    const reset = document.createElement('form');
    reset.className = 'admin-reset';
    reset.innerHTML = '<input placeholder="New password" aria-label="New password" maxlength="100"> <button>Reset password</button> <span role="status"></span>';
    const newPassword = reset.querySelector('input')!;
    const resetStatus = reset.querySelector('span')!;
    reset.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!newPassword.value || !credentials) {
        resetStatus.textContent = 'Enter the new password.';
        return;
      }
      resetStatus.textContent = 'Saving…';
      resetUserPassword(httpServerUrl(), credentials, user.name, newPassword.value).then(
        () => {
          resetStatus.textContent = `Password for ${user.name} changed.`;
          newPassword.value = '';
        },
        (error: unknown) => (resetStatus.textContent = error instanceof Error ? error.message : 'Could not reset the password.'),
      );
    });
    const gift = document.createElement('form');
    gift.className = 'admin-reset';
    gift.innerHTML = '<input type="number" min="1" step="1" placeholder="Gold" aria-label="Gold to give"> <button>Give gold</button> <span role="status"></span>';
    const goldInput = gift.querySelector('input')!;
    const giftStatus = gift.querySelector('span')!;
    gift.addEventListener('submit', (e) => {
      e.preventDefault();
      const amount = Number(goldInput.value);
      if (!credentials || !Number.isInteger(amount) || amount < 1) {
        giftStatus.textContent = 'Enter a whole number of gold.';
        return;
      }
      giftStatus.textContent = 'Sending…';
      giveUserGold(httpServerUrl(), credentials, user.name, amount).then(
        () => {
          giftStatus.textContent = `${amount} gold will reach ${user.name} next time they open the game.`;
          goldInput.value = '';
        },
        (error: unknown) => (giftStatus.textContent = error instanceof Error ? error.message : 'Could not give the gold.'),
      );
    });
    const dialog = document.createElement('dialog');
    dialog.className = 'admin-dialog';
    const heading = document.createElement('h2');
    heading.textContent = user.name;
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = 'Close';
    close.addEventListener('click', () => dialog.close());
    // Clicking the backdrop closes it too.
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog) dialog.close();
    });
    dialog.append(heading, details, reset, gift, close);
    item.append(toggle, dialog);
    list.append(item);
  }
}

async function showStatistics(profile: PlayerProfile): Promise<void> {
  const list = await levels.list();
  const names = new Map(list.map((l) => [l.id, l.name]));
  const hardest = hardestWords(profile, 10);
  root.innerHTML = `<div class="screen"><h1>Statistics</h1><h2>Hardest words</h2><table class="stats" id="words"></table><h2>Levels</h2><table class="stats" id="levels"></table><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  showBaseBehind(profile);
  const fill = (table: Element, header: string[], rows: string[][], empty: string) => {
    if (rows.length === 0) {
      const p = document.createElement('p');
      p.textContent = empty;
      table.replaceWith(p);
      return;
    }
    for (const [i, cells] of [header, ...rows].entries()) {
      const tr = document.createElement('tr');
      for (const text of cells) {
        const cell = document.createElement(i === 0 ? 'th' : 'td');
        cell.textContent = text;
        tr.append(cell);
      }
      table.append(tr);
    }
  };
  fill(
    root.querySelector('#words')!,
    ['Word', 'Answer', 'Level', 'Destroyed', 'Missed', 'Miss rate'],
    hardest.map((w) => [w.prompt, w.answer, names.get(w.levelId) ?? w.levelId, String(w.kills), String(w.misses), `${Math.round(w.missRate * 100)}%`]),
    'No missed words yet.',
  );
  fill(
    root.querySelector('#levels')!,
    ['Level', 'Plays', 'Wins', 'Destroyed', 'Missed', 'Wrong entries', 'Time'],
    Object.entries(profile.stats?.levels ?? {}).map(([id, s]) => [names.get(id) ?? id, String(s.plays), String(s.wins), String(s.kills), String(s.misses), String(s.wrongEntries), `${Math.round(s.seconds / 60)} min`]),
    'No levels played yet.',
  );
}

async function showWorldManager(profile: PlayerProfile): Promise<void> {
  // Show the screen at once with the worlds we already know; the server is asked in the background.
  let worlds = await levels.listWorlds();
  const chosen = new Set(availableWorldIds(profile, worlds, await levels.list()));
  root.innerHTML = `<div class="screen"><h1>Worlds</h1><p>Tick the worlds you want to see</p><div id="items" class="items world-checks"></div><div><button id="back">Back</button> <button id="create">＋ Create world</button> <button id="done">Done</button></div></div>`;
  root.querySelector('#create')!.addEventListener('click', () => showWorldEditor(profile));
  showBaseBehind(profile);
  const done = root.querySelector<HTMLButtonElement>('#done')!;
  const update = () => {
    done.disabled = chosen.size === 0;
  };
  const renderWorlds = () => {
    const items = root.querySelector('#items')!;
    items.replaceChildren();
    for (const { id, name } of worlds) {
      const label = document.createElement('label');
      label.className = 'world-check';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = chosen.has(id);
      box.addEventListener('change', () => {
        if (box.checked) chosen.add(id);
        else chosen.delete(id);
        update();
      });
      const icon = document.createElement('span');
      icon.className = 'world-check-icon';
      icon.innerHTML = worldIconHtml(id);
      const text = document.createElement('span');
      text.className = 'world-check-text';
      text.textContent = name;
      label.append(box, icon, text);
      if (levels.isOwned(id)) {
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'world-edit';
        edit.title = 'Edit world';
        edit.textContent = '✎';
        edit.addEventListener('click', (e) => {
          e.preventDefault();
          const stored = levels.customWorld(id);
          if (stored) showWorldEditor(profile, id, draftOf(stored));
        });
        label.append(edit);
      }
      items.append(label);
    }
    update();
  };
  renderWorlds();
  void levels.refresh().then(async () => {
    if (!root.contains(done)) return;
    worlds = await levels.listWorlds();
    renderWorlds();
  });
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  done.addEventListener('click', async () => {
    const next = { ...profile, enabledWorlds: worlds.filter((w) => chosen.has(w.id)).map((w) => w.id) };
    await repo.save(next);
    await showIntro(next);
  });
}

function showWorldEditor(profile: PlayerProfile, editingId?: string, initial?: WorldDraft): void {
  let icon: string = initial?.icon ?? WORLD_ICONS[0]!;
  let preset = initial?.preset ?? 'desert';
  root.innerHTML = `<div class="screen editor"><h1>${editingId ? 'Edit world' : 'Create world'}</h1>
    <div class="editor-head">
      <div class="difficulty-picker"><button type="button" id="iconbtn" class="editor-pick" title="Choose icon"></button><div id="iconopts" class="editor-options" hidden></div></div>
      <input id="wname" maxlength="${MAX_WORLD_NAME}" placeholder="World name" />
      <div class="difficulty-picker"><button type="button" id="themebtn" class="editor-pick" title="Choose theme"></button><div id="themeopts" class="editor-options right" hidden></div></div>
    </div>
    <div class="editor-label">Levels</div><div id="levels"></div>
    <button id="addlevel">＋ Add level</button>
    <div id="error" class="editor-error"></div>
    <div><button id="back">Back</button> ${editingId ? '<button id="delete">Delete world</button> ' : ''}<button id="publish">${editingId ? 'Save changes' : 'Publish for everyone'}</button></div></div>`;
  if (initial) root.querySelector<HTMLInputElement>('#wname')!.value = initial.name;
  showBaseBehind(profile);
  const iconBtn = root.querySelector<HTMLButtonElement>('#iconbtn')!;
  const themeBtn = root.querySelector<HTMLButtonElement>('#themebtn')!;
  const iconOpts = root.querySelector<HTMLElement>('#iconopts')!;
  const themeOpts = root.querySelector<HTMLElement>('#themeopts')!;
  const refreshButtons = () => {
    iconBtn.innerHTML = iconHtml(icon);
    themeBtn.style.background = THEME_PRESETS.find((p) => p.id === preset)?.color ?? '';
  };
  const floating = (btn: HTMLElement, box: HTMLElement, other: HTMLElement, items: { key: string; label: string; title: string; color?: string }[], current: () => string, set: (k: string) => void) => {
    for (const it of items) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'editor-pick';
      b.innerHTML = it.label;
      b.title = it.title;
      if (it.color) b.style.background = it.color;
      b.addEventListener('click', () => {
        set(it.key);
        box.hidden = true;
        refreshButtons();
      });
      box.append(b);
    }
    btn.addEventListener('click', () => {
      other.hidden = true;
      box.hidden = !box.hidden;
      box.querySelectorAll<HTMLElement>('.editor-pick').forEach((b, i) => b.classList.toggle('selected', items[i]!.key === current()));
    });
  };
  floating(iconBtn, iconOpts, themeOpts, WORLD_ICONS.map((e) => ({ key: e, label: iconHtml(e), title: 'Icon' })), () => icon, (k) => (icon = k));
  floating(themeBtn, themeOpts, iconOpts, THEME_PRESETS.map((p) => ({ key: p.id, label: '', title: p.name, color: p.color })), () => preset, (k) => (preset = k));
  refreshButtons();

  const levelsBox = root.querySelector('#levels')!;
  const addLevel = (draft?: LevelDraft) => {
    const card = document.createElement('div');
    card.className = 'editor-level';
    card.innerHTML = `<button type="button" class="lremove" title="Remove level" aria-label="Remove level">✕</button>
      <input class="lname" maxlength="${MAX_TEXT}" placeholder="Level name" />
      <label class="editor-row"><input type="checkbox" class="lquiz" /> <span>Quiz <small>– small spelling mistakes are accepted (not on short words)</small></span></label>
      <textarea class="lwords" rows="6"></textarea>`;
    const words = card.querySelector<HTMLTextAreaElement>('.lwords')!;
    const quiz = card.querySelector<HTMLInputElement>('.lquiz')!;
    const updateHint = () => {
      words.placeholder = quiz.checked
        ? 'One question per line: question = answer (use | for other accepted answers):\nWhat is the capital of France? = Paris\nWhich planet is the largest? = Jupiter\nWho painted the Mona Lisa? = Leonardo da Vinci | da Vinci'
        : 'One word per line: word = translation (use | for other accepted answers):\nhund = dog\nkatt = cat | kitten';
    };
    quiz.addEventListener('change', updateHint);
    updateHint();
    card.querySelector('.lremove')!.addEventListener('click', () => card.remove());
    if (draft) {
      card.querySelector<HTMLInputElement>('.lname')!.value = draft.name;
      quiz.checked = draft.quiz;
      words.value = formatWordLines(draft.words);
      updateHint();
    }
    levelsBox.append(card);
  };
  if (initial) initial.levels.forEach((l) => addLevel(l));
  else addLevel();
  root.querySelector('#addlevel')!.addEventListener('click', () => addLevel());
  root.querySelector('#back')!.addEventListener('click', () => void showWorldManager(profile));

  const publish = root.querySelector<HTMLButtonElement>('#publish')!;
  const error = root.querySelector<HTMLElement>('#error')!;
  root.querySelector<HTMLButtonElement>('#delete')?.addEventListener('click', async (e) => {
    if (!window.confirm(`Delete "${initial?.name ?? 'this world'}" for everyone? This cannot be undone.`)) return;
    const button = e.currentTarget as HTMLButtonElement;
    button.disabled = true;
    try {
      await levels.remove(editingId!);
      const next = profile.enabledWorlds ? { ...profile, enabledWorlds: profile.enabledWorlds.filter((w) => w !== editingId) } : profile;
      if (next !== profile) await repo.save(next);
      await showWorldManager(next);
    } catch (err) {
      error.textContent = err instanceof Error ? err.message : 'Could not delete.';
      button.disabled = false;
    }
  });
  publish.addEventListener('click', async () => {
    const draft: WorldDraft = {
      name: root.querySelector<HTMLInputElement>('#wname')!.value,
      icon,
      preset,
      levels: [...levelsBox.querySelectorAll<HTMLElement>('.editor-level')].map((card) => ({
        name: card.querySelector<HTMLInputElement>('.lname')!.value,
        promptLanguage: 'en',
        answerLanguage: 'en',
        quiz: card.querySelector<HTMLInputElement>('.lquiz')!.checked,
        words: parseWordLines(card.querySelector<HTMLTextAreaElement>('.lwords')!.value),
      })),
    };
    const problem = worldDraftError({ ...draft, name: cleanText(draft.name, MAX_WORLD_NAME), levels: draft.levels.map((l) => ({ ...l, name: cleanText(l.name) })) });
    if (problem) {
      error.textContent = problem;
      return;
    }
    publish.disabled = true;
    error.textContent = editingId ? 'Saving…' : 'Publishing…';
    try {
      if (editingId) {
        await levels.update(editingId, draft);
        await showWorldManager(profile);
        return;
      }
      const worldId = await levels.publish(draft);
      const next = { ...profile, ...(profile.enabledWorlds ? { enabledWorlds: [...profile.enabledWorlds, worldId] } : {}) };
      await repo.save(next);
      selectedWorldId = worldId;
      window.localStorage.setItem(SELECTED_WORLD_KEY, worldId);
      await showIntro(next);
    } catch (e) {
      error.textContent = e instanceof Error ? e.message : 'Could not publish.';
      publish.disabled = false;
    }
  });
}

async function showWeekSelect(profile: PlayerProfile, worldId: string): Promise<void> {
  selectedWorldId = worldId;
  window.localStorage.setItem(SELECTED_WORLD_KEY, worldId);
  await useWorldTheme(worldId);
  const worlds = await levels.listWorlds();
  const weeks = (await levels.list()).filter((l) => l.worldId === worldId);
  const currentId = findContinueLevelId(profile, weeks);
  const currentIndex = currentId ? weeks.findIndex((w) => w.id === currentId) : weeks.length;

  const title = worlds.find((w) => w.id === worldId)?.name ?? worldId;
  root.innerHTML = `<div class="screen"><h1></h1><div id="items" class="items"></div><button id="back">Back</button></div>`;
  root.querySelector('h1')!.className = 'world-title';
  root.querySelector('h1')!.innerHTML = `<span class="world-title-icon">${worldIconHtml(worldId)}</span>`;
  root.querySelector('h1')!.append(title);
  showBaseBehind(profile);
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  const items = root.querySelector('#items')!;
  weeks.forEach(({ id, week }, i) => {
    const row = document.createElement('div');
    row.className = 'week-row';
    const btn = document.createElement('button');
    const completed = profile.progress[id]?.completed;
    btn.textContent = `${i === currentIndex && !completed ? '→ ' : ''}Week ${week}${completed ? ' ✓' : ''}`;
    // Every week can be picked, whether or not the earlier ones are completed.
    const locked = false;
    btn.disabled = locked;
    if (i === currentIndex) btn.style.fontWeight = 'bold';
    const cleared = profile.difficultyCleared[id] ?? 0;
    const unlocked = playableDifficulty(profile, cleared);
    const chosenDifficulty = () => Math.min(selectedDifficulty.get(id) ?? unlocked, unlocked);
    btn.addEventListener('click', () => void startLevel(profile, id, chosenDifficulty()));
    row.append(btn);

    const picker = document.createElement('div');
    picker.className = 'difficulty-picker';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'difficulty-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.disabled = locked;
    const options = document.createElement('div');
    options.className = 'difficulty-options';
    options.hidden = true;
    const labelFor = (d: number) => `Difficulty ${d} (×${difficultySettings(d).goldMultiplier.toFixed(1)} gold)${d <= cleared ? ' ✓' : ''}`;
    const update = () => {
      const d = chosenDifficulty();
      toggle.innerHTML = skullSvg(d);
      toggle.title = `${labelFor(d)} – change difficulty`;
      toggle.setAttribute('aria-label', `${labelFor(d)}. Change difficulty`);
      for (const option of options.querySelectorAll<HTMLButtonElement>('.skull')) option.classList.toggle('selected', Number(option.dataset.difficulty) === d);
    };
    for (let d = 1; d <= MAX_DIFFICULTY; d++) {
      const skull = document.createElement('button');
      skull.type = 'button';
      skull.className = 'skull';
      skull.dataset.difficulty = String(d);
      skull.innerHTML = skullSvg(d);
      skull.disabled = d > unlocked;
      skull.classList.toggle('cleared', d <= cleared);
      skull.title = labelFor(d);
      skull.setAttribute('aria-label', labelFor(d));
      skull.addEventListener('click', () => {
        selectedDifficulty.set(id, d);
        options.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        update();
      });
      options.append(skull);
    }
    toggle.addEventListener('click', () => {
      options.hidden = !options.hidden;
      toggle.setAttribute('aria-expanded', String(!options.hidden));
    });
    update();
    picker.append(toggle, options);
    row.append(picker);
    items.append(row);
  });
}

/** Dev shortcut (dev server only): open with `?gold=5000` (or just `?gold`, meaning 10000) to add that much gold on load. */
function devGold(): number {
  if (!import.meta.env.DEV) return 0;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('gold')) return 0;
  const n = Number(params.get('gold'));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 10000;
}

async function loadPlayer(name: string | null): Promise<PlayerProfile> {
  const id = name ? `user:${name.toLowerCase()}` : PLAYER_ID;
  const profile = (await repo.load(id)) ?? createProfile(id, name ?? 'Player');
  const bonus = devGold();
  return bonus > 0 ? addGold(profile, bonus) : profile;
}

/** Adds gold given by the admin to the player's saved progress. */
async function grantBonus(id: string, name: string, gold: number): Promise<void> {
  if (gold <= 0) return;
  const profile = (await localRepo.load(id)) ?? createProfile(id, name);
  await repo.save(addGold(profile, gold));
}

/** Picks up gold the admin gave to the account this device is logged in to. */
async function claimGifts(): Promise<void> {
  const credentials = readCredentials(window.localStorage);
  if (!credentials) return;
  const result = await loginAccount(httpServerUrl(), credentials.name, credentials.password);
  if (result.status === 'ok') {
    // Devices that still hold a password swap it for a session token.
    if (result.token !== credentials.password) rememberCredentials(window.localStorage, result.name, result.token);
    await grantBonus(`user:${result.name.toLowerCase()}`, result.name, result.bonusGold);
  }
}

await Promise.race([claimGifts(), new Promise((resolve) => setTimeout(resolve, 2500))]);
await showIntro(await loadPlayer(window.localStorage.getItem(LAST_USER_KEY)));
