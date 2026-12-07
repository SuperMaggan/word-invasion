import { activatePickup, pickupKindFor, stepPickups, takePickup, type PickupSpec } from './core/abilities';
import { accuracy, commitRun, emptyRun, hardestWords, recordKill, recordMiss, type RunStats } from './core/stats';
import { addGold, applyAnswer, createProfile, findContinueLevelId } from './core/game';
import { createBattle, ENEMY_GOLD, fire, isBoss, isDefeated, stepBattle } from './core/battle';
import { difficultySettings, enemyQuota, MAX_DIFFICULTY, unlockedDifficulty } from './core/difficulty';
import type { PlayerProfile } from './core/types';
import { inDirection, languageName } from './core/levelDirection';
import { createWorld } from './core/world';
import {
  buyUpgrade,
  chooseClass,
  CLASS_COST,
  CLASSES,
  FACTORY_SECONDS,
  factoryGold,
  freezeSeconds,
  goldForKill,
  interestOn,
  interestRate,
  laserDamage,
  maxLives,
  nextUpgradeCost,
  UPGRADE_SECTIONS,
  UPGRADES,
  upgradeLevel,
} from './core/upgrades';
import { LocalStoragePlayerRepository } from './storage/localStoragePlayerRepository';
import { StaticLevelProvider } from './levels/staticLevelProvider';
import { drawUpgradeIcon, INTRO_SHOT_CYCLE, renderIntro, renderWorld, setGroundTheme } from './ui/worldRenderer';
import { showMultiplayer } from './ui/multiplayerScreens';

const PLAYER_ID = 'local-player';
/** Owner id for the single player's class pickups. */
const ME = 'me';
const LAST_USER_KEY = 'word-invasion:last-user';
const repo = new LocalStoragePlayerRepository(window.localStorage);
const levels = new StaticLevelProvider();
const world = createWorld();
const root = document.getElementById('app')!;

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
  direction.textContent = `${languageName(level.promptLanguage)} → ${languageName(level.answerLanguage)}  ⇄`;
  direction.addEventListener('click', () => {
    window.localStorage.setItem(DIRECTION_KEY, isReversed() ? '0' : '1');
    void startLevel(profile, levelId, difficulty);
  });
  root.querySelector('h1')!.textContent = level.name;
  root.querySelector('p')!.textContent = `Difficulty ${difficulty} · ${level.words.length} words · ${enemyQuota(difficulty, level.words.length)} enemies`;
  const list = root.querySelector('#words')!;
  for (const w of level.words) {
    const li = document.createElement('li');
    li.textContent = `${w.prompt} → ${w.answers.join(' / ')}`;
    list.append(li);
  }
  root.querySelector('#defend')!.addEventListener('click', () => void runLevel(profile, levelId, difficulty));
  root.querySelector('#back')!.addEventListener('click', () => void showDifficultySelect(profile, levelId));
}

interface RunSummary {
  stats: RunStats;
  killGold: number;
  factoryGold: number;
  interest: number;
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
  let factoryClock = 0;
  const pickupSpecs: PickupSpec[] = [];
  const kind = pickupKindFor(profile.playerClass);
  if (kind) pickupSpecs.push({ owner: ME, kind });
  const damage = laserDamage(profile);
  const freezeFor = freezeSeconds(profile.playerClass === 'chronomancer' ? upgradeLevel(profile, 'chrono-power') : 0);
  let last = performance.now();
  let frame = 0;

  root.innerHTML = `<div class="battle">${CANVAS_HTML}<p id="hud" class="hint"></p><div id="paused" class="paused" hidden>Paused<div class="pause-menu"><button id="resume">Resume</button><button id="abandon">Abandon base</button></div></div></div>`;
  const canvas = root.querySelector('canvas')!;
  const hud = root.querySelector('#hud')!;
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
      interest = interestOn(profile);
      profile = { ...profile, gold: profile.gold + interest, difficultyCleared: { ...profile.difficultyCleared, [levelId]: cleared } };
    }
    await repo.save(profile);
    if (won) {
      void showLevelComplete(profile, levelId, settings.level, { stats: run, killGold, factoryGold: factoryEarned, interest });
      return;
    }
    root.innerHTML = `<div class="screen"><h1>${level.name}</h1><p>${message}</p><div><button id="again">Play again</button> <button id="back">Back</button></div></div>`;
    root.querySelector('#again')!.addEventListener('click', () => void startLevel(profile, levelId, settings.level));
    root.querySelector('#back')!.addEventListener('click', () => void showDifficultySelect(profile, levelId));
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
    const result = fire(battle, typed, (g) => goldForKill(profile, g, settings.goldMultiplier), damage);
    battle = result.state;
    if (result.hit) {
      const isMissile = result.hit.type === 'missile';
      profile = applyAnswer(profile, level!, result.hit.word, typed);
      if (result.killed) {
        const gold = goldForKill(profile, ENEMY_GOLD[result.hit.type], settings.goldMultiplier);
        profile = addGold(profile, gold);
        killGold += gold;
        if (!isMissile) {
          sessionMastered.push(result.hit.word.id);
          recordKill(run, result.hit.word);
        }
      }
      void repo.save(profile);
      if (result.killed && isBoss(result.hit.type)) void finish('Boss defeated! Level complete!', true);
      else if (!settings.boss && sessionMastered.length >= enemyQuota(settings.level, level!.words.length)) void finish('Level complete!', true);
      return;
    }
    const taken = takePickup(battle, ME, typed);
    if (taken) {
      battle = activatePickup(taken.state, taken.pickup, freezeFor);
      return;
    }
    if (typed) run.wrongEntries++;
  }

  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    run.seconds += dt;
    battle = stepBattle(battle, dt, level, sessionMastered, world, Math.random, upgradeLevel(profile, 'wall'), settings);
    for (const e of battle.landed) if (e.type !== 'missile') recordMiss(run, e.word);
    battle = stepPickups(battle, dt, level, pickupSpecs);
    factoryClock += dt;
    while (factoryClock >= FACTORY_SECONDS) {
      factoryClock -= FACTORY_SECONDS;
      const gold = factoryGold(profile);
      profile = addGold(profile, gold);
      factoryEarned += gold;
    }
    hud.textContent = `Difficulty ${settings.level} · ${level.quiz ? 'Answer the question' : `Translate ${level.promptLanguage} → ${level.answerLanguage}`}, then press Enter · Esc to pause`;
    renderWorld(canvas, world, {
      battle,
      typed,
      gold: profile.gold,
      enemiesLeft: Math.max(0, enemyQuota(settings.level, level.words.length) - sessionMastered.length),
      houses: upgradeLevel(profile, 'houses'),
      refinery: upgradeLevel(profile, 'refinery'),
      wall: upgradeLevel(profile, 'wall'),
      laser: upgradeLevel(profile, 'laser'),
      factory: upgradeLevel(profile, 'factory'),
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
  document.addEventListener('keydown', onKey);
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
    <div><button id="menu">Menu</button> <button id="upgrades">Upgrades</button> <button id="next"${canContinue ? '' : ' disabled'}>Next</button></div></div>`;
  root.querySelector('p')!.textContent = `${level.name} · difficulty ${difficulty}`;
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

async function showIntro(profile: PlayerProfile): Promise<void> {
  await useWorldTheme();
  const list = await levels.list();
  const continueId = findContinueLevelId(profile, list);
  root.innerHTML = `<div class="battle">${CANVAS_HTML}<div class="screen intro"><h1>Word Invasion</h1>
    <button id="continue">Continue</button>
    <button id="select">Level select</button>
    <button id="multiplayer">Multiplayer</button>
    <button id="upgrade">Upgrade <span class="gold"><span class="coin"></span>${profile.gold}</span></button>
    <button id="stats">Statistics</button>
    <p id="note"></p>
  </div><span class="version"></span><span class="author">supermagnus@gmail.com</span><div class="account"></div></div>`;
  root.querySelector('.version')!.textContent = __APP_VERSION__;
  renderAccount(root.querySelector<HTMLElement>('.account')!, profile);

  const canvas = root.querySelector('canvas')!;
  root.querySelector<HTMLElement>('h1')!.style.animationDuration = `${INTRO_SHOT_CYCLE}s`;
  const start = performance.now();
  const animate = (now: number) => {
    if (!canvas.isConnected) return;
    renderIntro(canvas, world, {
      time: (now - start) / 1000,
      houses: upgradeLevel(profile, 'houses'),
      wall: upgradeLevel(profile, 'wall'),
      laser: upgradeLevel(profile, 'laser'),
    });
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);

  const cont = root.querySelector<HTMLButtonElement>('#continue')!;
  if (continueId) {
    const next = list.find((l) => l.id === continueId);
    const difficulty = unlockedDifficulty(profile.difficultyCleared[continueId] ?? 0);
    if (next) cont.textContent = `Continue: ${next.name} (difficulty ${difficulty})`;
    cont.addEventListener('click', () => void startLevel(profile, continueId, difficulty));
  } else {
    cont.disabled = true;
    root.querySelector('#note')!.textContent = list.length ? 'All levels completed!' : 'No levels available.';
  }
  root.querySelector('#select')!.addEventListener('click', () => void showWorldSelect(profile));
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
    });
  });
  root.querySelector('#upgrade')!.addEventListener('click', () => showUpgrade(profile));
  root.querySelector('#stats')!.addEventListener('click', () => void showStatistics(profile));
}

async function switchPlayer(name: string | null): Promise<void> {
  if (name) window.localStorage.setItem(LAST_USER_KEY, name);
  else window.localStorage.removeItem(LAST_USER_KEY);
  await showIntro(await loadPlayer(name));
}

function renderAccount(box: HTMLElement, profile: PlayerProfile): void {
  if (profile.id !== PLAYER_ID) {
    const who = document.createElement('button');
    who.className = 'account-name';
    who.textContent = `👤 ${profile.name}`;
    who.title = 'Click to log out';
    who.addEventListener('click', () => void switchPlayer(null));
    box.replaceChildren(who);
    return;
  }
  const login = document.createElement('button');
  login.textContent = 'Log in';
  login.addEventListener('click', () => {
    const form = document.createElement('form');
    form.innerHTML = '<input maxlength="20" placeholder="Your name" aria-label="Name"> <button>OK</button>';
    const input = form.querySelector('input')!;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (name) void switchPlayer(name);
    });
    box.replaceChildren(form);
    input.focus();
  });
  box.replaceChildren(login);
}

function showUpgrade(profile: PlayerProfile, onBack?: () => void, tab = UPGRADE_SECTIONS[0]!.id): void {
  root.innerHTML = `<div class="screen"><h1>Upgrade</h1><p>Gold: ${profile.gold}</p><div class="tabs"></div><div id="sections" class="sections"></div><button id="back">Back</button></div>`;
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
  box.innerHTML = `<h2>${section.name}</h2>`;
  if (section.id === 'classes') box.append(...classCards(profile, onBack));
  for (const def of UPGRADES.filter((u) => u.sectionId === section.id)) {
    // A class upgrade is only offered to the class it belongs to.
    const owner = CLASSES.find((c) => c.upgradeId === def.id);
    if (owner && profile.playerClass !== owner.id) continue;
    const level = upgradeLevel(profile, def.id);
    const cost = nextUpgradeCost(def, level);
    const row = document.createElement('div');
    row.className = 'upgrade';
    const pills = Array.from({ length: def.maxLevel }, (_, i) => `<span class="pill${i < level ? ' on' : ''}"></span>`).join('');
    row.innerHTML = `<canvas class="icon"></canvas><div class="info"><h3>${def.name} <small>(${level}/${def.maxLevel})</small></h3><p class="desc">${def.description}</p><div class="buyrow"><button class="buy"></button><div class="pills">${pills}</div></div></div>`;
    drawUpgradeIcon(row.querySelector('canvas')!, def.id, level);
    const buy = row.querySelector<HTMLButtonElement>('.buy')!;
    buy.textContent = cost === null ? 'MAX' : `+ ${cost} gold`;
    buy.disabled = cost === null || profile.gold < cost;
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
    note.textContent = bank > 0 ? `Bank interest: ${Math.round(interestRate(bank) * 100)}% of your gold after each won round (${interestOn(profile)} gold now).` : '';
    if (note.textContent) box.append(note);
  }
  sections.append(box);
}

/** One card per class; a class can be bought once and then stays for good. */
function classCards(profile: PlayerProfile, onBack?: () => void): HTMLElement[] {
  return CLASSES.map((cls) => {
    const card = document.createElement('div');
    card.className = `upgrade class${profile.playerClass === cls.id ? ' chosen' : ''}`;
    card.innerHTML = `<div class="class-icon"></div><div class="info"><h3></h3><p class="desc"></p><div class="buyrow"><button class="buy"></button></div></div>`;
    card.querySelector('.class-icon')!.textContent = cls.icon;
    card.querySelector('h3')!.textContent = cls.name;
    card.querySelector('.desc')!.textContent = cls.description;
    const buy = card.querySelector<HTMLButtonElement>('.buy')!;
    if (profile.playerClass === cls.id) buy.textContent = 'Chosen';
    else buy.textContent = `Choose · ${CLASS_COST} gold`;
    buy.disabled = profile.playerClass !== undefined || profile.gold < CLASS_COST;
    buy.addEventListener('click', () => {
      const next = chooseClass(profile, cls.id);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, 'classes');
    });
    return card;
  });
}

async function showStatistics(profile: PlayerProfile): Promise<void> {
  const list = await levels.list();
  const names = new Map(list.map((l) => [l.id, l.name]));
  const hardest = hardestWords(profile, 10);
  root.innerHTML = `<div class="screen"><h1>Statistics</h1><h2>Hardest words</h2><table class="stats" id="words"></table><h2>Levels</h2><table class="stats" id="levels"></table><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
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

async function showWorldSelect(profile: PlayerProfile): Promise<void> {
  await useWorldTheme();
  const worlds = await levels.listWorlds();
  root.innerHTML = `<div class="screen"><h1>Select world</h1><div id="items" class="items"></div><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  const items = root.querySelector('#items')!;
  for (const { id, name } of worlds) {
    const btn = document.createElement('button');
    btn.textContent = name;
    btn.addEventListener('click', () => void showWeekSelect(profile, id));
    items.append(btn);
  }
}

async function showWeekSelect(profile: PlayerProfile, worldId: string): Promise<void> {
  await useWorldTheme(worldId);
  const worlds = await levels.listWorlds();
  const weeks = (await levels.list()).filter((l) => l.worldId === worldId);
  const currentId = findContinueLevelId(profile, weeks);
  const currentIndex = currentId ? weeks.findIndex((w) => w.id === currentId) : weeks.length;

  const title = worlds.find((w) => w.id === worldId)?.name ?? worldId;
  root.innerHTML = `<div class="screen"><h1></h1><div id="items" class="items"></div><button id="back">Back</button></div>`;
  root.querySelector('h1')!.textContent = title;
  root.querySelector('#back')!.addEventListener('click', () => void showWorldSelect(profile));
  const items = root.querySelector('#items')!;
  weeks.forEach(({ id, week }, i) => {
    const btn = document.createElement('button');
    const completed = profile.progress[id]?.completed;
    btn.textContent = `Week ${week}${completed ? ' ✓' : i === currentIndex ? ' (current)' : ''}`;
    // Later weeks stay locked until the earlier ones are completed.
    btn.disabled = i > currentIndex;
    if (i === currentIndex) btn.style.fontWeight = 'bold';
    btn.addEventListener('click', () => void showDifficultySelect(profile, id));
    items.append(btn);
  });
}

async function showDifficultySelect(profile: PlayerProfile, levelId: string): Promise<void> {
  const level = await levels.get(levelId);
  if (!level) return;
  await useWorldTheme(level.worldId);
  const cleared = profile.difficultyCleared[levelId] ?? 0;
  const unlocked = unlockedDifficulty(cleared);
  root.innerHTML = `<div class="screen"><h1></h1><p>Select difficulty</p><div id="items" class="items"></div><button id="back">Back</button></div>`;
  root.querySelector('h1')!.textContent = level.name;
  root.querySelector('#back')!.addEventListener('click', () => void showWeekSelect(profile, level.worldId));
  const items = root.querySelector('#items')!;
  for (let d = 1; d <= MAX_DIFFICULTY; d++) {
    const btn = document.createElement('button');
    btn.textContent = `Difficulty ${d} (×${difficultySettings(d).goldMultiplier.toFixed(1)} gold)${d <= cleared ? ' ✓' : ''}`;
    btn.disabled = d > unlocked;
    btn.addEventListener('click', () => void startLevel(profile, levelId, d));
    items.append(btn);
  }
}

async function loadPlayer(name: string | null): Promise<PlayerProfile> {
  const id = name ? `user:${name.toLowerCase()}` : PLAYER_ID;
  return (await repo.load(id)) ?? createProfile(id, name ?? 'Player');
}

await showIntro(await loadPlayer(window.localStorage.getItem(LAST_USER_KEY)));
