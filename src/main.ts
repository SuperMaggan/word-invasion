import { addGold, applyAnswer, createProfile, findContinueLevelId } from './core/game';
import { createBattle, ENEMY_GOLD, fire, isBoss, isDefeated, stepBattle } from './core/battle';
import { difficultySettings, enemyQuota, MAX_DIFFICULTY, unlockedDifficulty } from './core/difficulty';
import type { PlayerProfile } from './core/types';
import { createWorld } from './core/world';
import { buyUpgrade, goldForKill, maxLives, nextUpgradeCost, UPGRADE_SECTIONS, UPGRADES, upgradeLevel } from './core/upgrades';
import { LocalStoragePlayerRepository } from './storage/localStoragePlayerRepository';
import { StaticLevelProvider } from './levels/staticLevelProvider';
import { drawUpgradeIcon, INTRO_SHOT_CYCLE, renderIntro, renderWorld } from './ui/worldRenderer';
import { showMultiplayer } from './ui/multiplayerScreens';

const PLAYER_ID = 'local-player';
const LAST_USER_KEY = 'word-invasion:last-user';
const repo = new LocalStoragePlayerRepository(window.localStorage);
const levels = new StaticLevelProvider();
const world = createWorld();
const root = document.getElementById('app')!;

const CANVAS_HTML = '<canvas></canvas>';

async function startLevel(profile: PlayerProfile, levelId: string, difficulty = 1): Promise<void> {
  const level = await levels.get(levelId);
  if (!level) return;
  root.innerHTML = `<div class="screen"><h1></h1><p></p><ul id="words" class="wordlist"></ul><div><button id="back">Back</button> <button id="defend">Defend</button></div></div>`;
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

async function runLevel(initial: PlayerProfile, levelId: string, difficulty = 1): Promise<void> {
  const level = await levels.get(levelId);
  if (!level) return;

  const settings = difficultySettings(difficulty);
  let profile = initial;
  let battle = createBattle(maxLives(profile));
  let typed = '';
  // Words destroyed in this run; kept separate so a completed level can be replayed.
  const sessionMastered: string[] = [];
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
    if (won) {
      const cleared = Math.max(profile.difficultyCleared[levelId] ?? 0, settings.level);
      profile = { ...profile, difficultyCleared: { ...profile.difficultyCleared, [levelId]: cleared } };
    }
    await repo.save(profile);
    const next = won && settings.level < MAX_DIFFICULTY;
    root.innerHTML = `<div class="screen"><h1>${level.name}</h1><p>${message}</p><div>${next ? '<button id="next">Next difficulty</button> ' : ''}<button id="again">Play again</button> <button id="back">Back</button></div></div>`;
    root.querySelector('#next')?.addEventListener('click', () => void startLevel(profile, levelId, settings.level + 1));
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
      const result = fire(battle, typed, (g) => goldForKill(profile, g, settings.goldMultiplier));
      battle = result.state;
      if (result.hit) {
        profile = applyAnswer(profile, level!, result.hit.word, typed);
        if (result.killed) {
          profile = addGold(profile, goldForKill(profile, ENEMY_GOLD[result.hit.type], settings.goldMultiplier));
          sessionMastered.push(result.hit.word.id);
        }
        void repo.save(profile);
        if (result.killed && isBoss(result.hit.type)) void finish('Boss defeated! Level complete!', true);
        else if (!settings.boss && sessionMastered.length >= enemyQuota(settings.level, level!.words.length)) void finish('Level complete!', true);
      }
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

  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    battle = stepBattle(battle, dt, level, sessionMastered, world, Math.random, upgradeLevel(profile, 'wall'), settings);
    hud.textContent = `Difficulty ${settings.level} · Translate ${level.promptLanguage} → ${level.answerLanguage}, then press Enter · Esc to pause`;
    renderWorld(canvas, world, { battle, typed, gold: profile.gold, houses: upgradeLevel(profile, 'houses'), refinery: upgradeLevel(profile, 'refinery'), wall: upgradeLevel(profile, 'wall'), time: now / 1000 });
    if (isDefeated(battle)) {
      void finish('The base has fallen!');
      return;
    }
    frame = requestAnimationFrame(tick);
  };

  root.querySelector('#abandon')!.addEventListener('click', () => {
    stop();
    void showWeekSelect(profile, level.worldId);
  });
  root.querySelector('#resume')!.addEventListener('click', togglePause);
  document.addEventListener('keydown', onKey);
  frame = requestAnimationFrame(tick);
}

async function showIntro(profile: PlayerProfile): Promise<void> {
  const list = await levels.list();
  const continueId = findContinueLevelId(profile, list);
  root.innerHTML = `<div class="battle">${CANVAS_HTML}<div class="screen intro"><h1>Word Invasion</h1>
    <button id="continue">Continue</button>
    <button id="select">Level select</button>
    <button id="multiplayer">Multiplayer</button>
    <button id="upgrade">Upgrade <span class="gold"><span class="coin"></span>${profile.gold}</span></button>
    <p id="note"></p>
  </div><div class="account"></div></div>`;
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
  root.querySelector('#multiplayer')!.addEventListener('click', () => {
    let current = profile;
    showMultiplayer({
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

function showUpgrade(profile: PlayerProfile): void {
  root.innerHTML = `<div class="screen"><h1>Upgrade</h1><p>Gold: ${profile.gold}</p><div id="sections" class="sections"></div><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  const sections = root.querySelector('#sections')!;

  for (const section of UPGRADE_SECTIONS) {
    const box = document.createElement('div');
    box.className = 'upgrade-section';
    box.innerHTML = `<h2>${section.name}</h2>`;
    for (const def of UPGRADES.filter((u) => u.sectionId === section.id)) {
      const level = upgradeLevel(profile, def.id);
      const cost = nextUpgradeCost(def, level);
      const row = document.createElement('div');
      row.className = 'upgrade';
      const pills = Array.from(
        { length: def.maxLevel },
        (_, i) => `<span class="pill${i < level ? ' on' : ''}"></span>`,
      ).join('');
      row.innerHTML = `<canvas class="icon"></canvas><div class="info"><h3>${def.name} <small>(${level}/${def.maxLevel})</small></h3><p class="desc">${def.description}</p><div class="buyrow"><button class="buy"></button><div class="pills">${pills}</div></div></div>`;
      drawUpgradeIcon(row.querySelector('canvas')!, def.id, level);
      const buy = row.querySelector<HTMLButtonElement>('.buy')!;
      buy.textContent = cost === null ? 'MAX' : `+ ${cost} gold`;
      buy.disabled = cost === null || profile.gold < cost;
      buy.addEventListener('click', () => {
        const next = buyUpgrade(profile, def);
        if (!next) return;
        void repo.save(next);
        showUpgrade(next);
      });
      box.append(row);
    }
    sections.append(box);
  }
}

async function showWorldSelect(profile: PlayerProfile): Promise<void> {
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
