import { availableWorldIds, findContinueLevelId, unlockedDifficultyForProfile } from '../core/game';
import { characterName, levelProgress, playerExp, playerLevel, withMinLevel } from '../core/experience';

/** The level dev mode guarantees. */
const DEV_LEVEL = 20;
import { MAX_DIFFICULTY } from '../core/difficulty';
import type { PlayerProfile } from '../core/types';
import { CLASSES, equippedArtifacts, upgradeLevel, upgradePercent } from '../core/upgrades';
import { httpServerUrl } from '../net/client';
import { forgetCredentials, loginAccount, readCredentials, rememberCredentials } from '../storage/accountSync';
import { INTRO_SHOT_CYCLE, renderIntro, type IntroScene } from '../ui/worldRenderer';
import { showMultiplayer } from '../ui/multiplayerScreens';
import { worldIconHtml } from '../ui/worldIcons';
import { AVATARS, avatarOf } from '../ui/avatars';
import { skullSvg } from '../ui/skullIcons';
import { PLAYER_ID, ADMIN_NAME, DEV_KEY, devMode, LAST_USER_KEY, SELECTED_WORLD_KEY, localRepo, repo, levels, world, root, state, CANVAS_HTML, useWorldTheme, useLevelTheme, loadPlayer, grantBonus } from '../app/context';
import { runLevel } from './game';
import { showUpgrade } from './upgrades';
import { showBestiary } from './bestiary';
import { showHighscores } from './highscores';
import { showAdmin } from './admin';
import { showStatistics } from './statistics';
import { showQuests } from './quests';
import { claimableQuests, ensureDailyQuests } from '../core/quests';
import { selectedAchievementTitle, updateAchievements } from '../core/achievements';
import { showAchievements } from './achievements';
import { showWorldManager } from './worlds';
import { showWeekSelect } from './weekSelect';

export function introScene(profile: PlayerProfile, time: number, enemies: boolean): IntroScene {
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

const HOW_TO_PLAY_KEY = 'word-invasion:how-to-play:v1';

/** Shows the player's base behind the menu screen currently in `root`, without enemies. */
export function showBaseBehind(profile: PlayerProfile): void {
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

export async function showIntro(profile: PlayerProfile): Promise<void> {
  if (devMode(profile)) {
    const leveled = withMinLevel(profile, DEV_LEVEL);
    if (leveled !== profile) {
      profile = leveled;
      void repo.save(profile);
    }
  }
  const withQuests = ensureDailyQuests(profile);
  const withAchievements = updateAchievements(withQuests);
  if (withAchievements !== profile) {
    profile = withAchievements;
    void repo.save(profile);
  }
  const worlds = await levels.listWorlds();
  const allLevels = await levels.list();
  const availableIds = availableWorldIds(profile, worlds, allLevels);
  const availableWorlds = worlds.filter((w) => availableIds.includes(w.id));
  if (!availableIds.includes(state.selectedWorldId)) state.selectedWorldId = availableIds[0] ?? '';
  if (state.selectedWorldId) await useWorldTheme(state.selectedWorldId);
  else await useWorldTheme();
  window.localStorage.setItem(SELECTED_WORLD_KEY, state.selectedWorldId);
  const list = allLevels.filter((l) => availableIds.includes(l.worldId));
  const worldLevels = list.filter((l) => l.worldId === state.selectedWorldId);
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
    <button id="character" class="character-btn" type="button"><span class="character-title"><span class="character-name"></span><span class="character-level"></span></span><span class="exp-bar"><span class="exp-fill"></span><span class="exp-text"></span></span></button>
    <button id="upgrade">Upgrade <span class="upgrade-percent">${upgradePercent(profile)}%</span> <span class="gold"><span class="coin"></span>${profile.gold}</span></button>
    <p id="note"></p>
  </div><button id="bestiary" class="corner-btn" type="button" title="Enemies" aria-label="Enemies">👾</button><div class="account"><button id="stats" type="button" title="Statistics" aria-label="Statistics"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3 17V9h4v8zM8 17V3h4v14zM13 17v-6h4v6z" fill="currentColor"/></svg></button><button id="quests" type="button" title="Daily quests" aria-label="Daily quests">📜<span class="quest-badge"></span></button><button id="achievements" type="button" title="Achievements and titles" aria-label="Achievements and titles">🏅</button><button id="highscores" type="button" title="Highscores" aria-label="Highscores">🏆</button><span class="account-slot"></span></div></div>`;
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
    const difficulty = unlockedDifficultyForProfile(profile);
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
    const selected = availableWorlds.find((w) => w.id === state.selectedWorldId);
    worldToggle.innerHTML = worldIconHtml(state.selectedWorldId);
    worldToggle.title = selected ? `Selected world: ${selected.name}` : 'No worlds available';
    worldToggle.setAttribute('aria-label', selected ? `Selected world: ${selected.name}. Change world` : 'No worlds available');
    selectLevel.disabled = !selected;
    for (const option of worldOptions.querySelectorAll<HTMLButtonElement>('.world-option[data-world-id]')) {
      option.classList.toggle('selected', option.dataset.worldId === state.selectedWorldId);
      option.setAttribute('aria-pressed', String(option.dataset.worldId === state.selectedWorldId));
    }
  };
  for (const { id, name } of availableWorlds) {
    const option = document.createElement('button');
    option.type = 'button';
    option.className = 'world-option';
    option.dataset.worldId = id;
    option.setAttribute('aria-label', name);
    option.setAttribute('aria-pressed', String(id === state.selectedWorldId));
    const icon = document.createElement('span');
    icon.className = 'world-option-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = worldIconHtml(id);
    const label = document.createElement('span');
    label.className = 'world-option-name';
    label.textContent = name;
    option.append(icon, label);
    option.addEventListener('click', () => {
      state.selectedWorldId = id;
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
    if (state.selectedWorldId) void showWeekSelect(profile, state.selectedWorldId);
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
  const progress = levelProgress(playerExp(profile));
  root.querySelector('.character-name')!.textContent = [CLASSES.find((c) => c.id === profile.playerClass)?.icon, characterName(profile)].filter(Boolean).join(' ');
  root.querySelector('.character-level')!.textContent = `${playerLevel(profile)}`;
  root.querySelector('.exp-text')!.textContent = `${progress.into} / ${progress.needed}`;
  root.querySelector<HTMLElement>('.exp-fill')!.style.width = `${Math.round((progress.into / progress.needed) * 100)}%`;
  root.querySelector('#character')!.addEventListener('click', () => showUpgrade(profile, undefined, 'classes'));
  root.querySelector('#stats')!.addEventListener('click', () => void showStatistics(profile));
  root.querySelector('#highscores')!.addEventListener('click', () => void showHighscores(profile));
  const badge = root.querySelector<HTMLElement>('.quest-badge')!;
  const claimable = claimableQuests(profile);
  badge.textContent = String(claimable);
  badge.hidden = claimable === 0;
  root.querySelector('#quests')!.addEventListener('click', () => showQuests(profile));
  root.querySelector('#achievements')!.addEventListener('click', () => showAchievements(profile));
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

  const hasPlayed = Object.keys(profile.progress).length > 0 || Object.keys(profile.difficultyCleared).length > 0 || !!profile.stats;
  const tutorialKey = `${HOW_TO_PLAY_KEY}:${profile.id}`;
  if (!hasPlayed && window.localStorage.getItem(tutorialKey) !== '1') {
    const firstLevelId = continueId ?? worldLevels[0]?.id;
    const tutorial = document.createElement('dialog');
    tutorial.className = 'first-run-tutorial';
    tutorial.setAttribute('aria-labelledby', 'tutorial-title');
    tutorial.innerHTML = `<h2 id="tutorial-title">How to play</h2>
      <p>Read the word above an enemy, type its translation, then press Enter to fire.</p>
      <p>Stop enemies from reaching your base!</p>
      <div class="tutorial-actions"><button type="button" class="tutorial-start"${firstLevelId ? '' : ' disabled'}>Start first level</button><button type="button" class="tutorial-skip">Skip</button></div>`;
    root.append(tutorial);
    const dismiss = () => {
      window.localStorage.setItem(tutorialKey, '1');
      tutorial.close();
      tutorial.remove();
    };
    tutorial.querySelector('.tutorial-skip')!.addEventListener('click', dismiss);
    tutorial.addEventListener('cancel', (event) => {
      event.preventDefault();
      dismiss();
    });
    tutorial.querySelector('.tutorial-start')!.addEventListener('click', () => {
      if (!firstLevelId) return;
      const difficulty = unlockedDifficultyForProfile(profile);
      dismiss();
      void runLevel(profile, firstLevelId, difficulty);
    });
    tutorial.showModal();
  }
}

export async function switchPlayer(name: string | null): Promise<void> {
  if (name) window.localStorage.setItem(LAST_USER_KEY, name);
  else window.localStorage.removeItem(LAST_USER_KEY);
  await showIntro(await loadPlayer(name));
}

export function renderAccount(box: HTMLElement, profile: PlayerProfile): void {
  if (profile.id !== PLAYER_ID) {
    const wrap = document.createElement('div');
    wrap.className = 'account-menu-wrap';
    const who = document.createElement('button');
    who.className = 'account-name';
    who.setAttribute('aria-expanded', 'false');
    who.title = 'Choose icon or log out';
    who.innerHTML = `<span class="avatar"></span> `;
    const classIcon = CLASSES.find((c) => c.id === profile.playerClass)?.icon;
    who.querySelector('.avatar')!.textContent = classIcon ? ` ` : avatarOf(profile);
    const title = selectedAchievementTitle(profile)?.title;
    who.append(title ? `${title} ${profile.name}` : profile.name);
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
        // Dev mode plays a separate copy of the profile, so reload whichever one is now active.
        void repo.load(profile.id).then((active) => showIntro(active ?? profile));
      });
      dev.append(box2, ' Dev');
      dev.title = 'Dev mode: a separate profile with every difficulty, free purchases and level 20';
      const devControls = document.createElement('div');
      devControls.className = 'dev-controls';
      devControls.append(dev);
      if (devMode(profile)) {
        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'dev-reset-upgrades';
        reset.textContent = 'Reset all upgrades';
        reset.title = 'Clear all purchased upgrade levels in the dev profile';
        const status = document.createElement('span');
        status.className = 'dev-reset-status';
        status.setAttribute('role', 'status');
        reset.addEventListener('click', () => {
          reset.disabled = true;
          const next = { ...profile, upgrades: {} };
          void repo.save(next).then(
            () => showIntro(next),
            (error: unknown) => {
              reset.disabled = false;
              status.textContent = error instanceof Error ? error.message : 'Could not reset upgrades.';
            },
          );
        });
        devControls.append(reset, status);
      }
      wrap.append(devControls);
    }
    box.replaceChildren(wrap);
    return;
  }
  const login = document.createElement('button');
  login.textContent = 'Log in';
  login.addEventListener('click', () => {
    const form = document.createElement('form');
    form.className = 'login-form';
    form.innerHTML = '<input class="login-name" maxlength="20" placeholder="Username" aria-label="Username" autocomplete="username"> <input class="login-password" type="password" maxlength="100" placeholder="Password" aria-label="Password" autocomplete="current-password"> <button>Login or create</button>';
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
