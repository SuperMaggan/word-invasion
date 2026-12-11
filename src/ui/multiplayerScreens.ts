import type { LevelProvider } from '../levels/levelProvider';
import { createAbilityBar } from './abilityBar';
import { difficultySettings, MAX_DIFFICULTY } from '../core/difficulty';
import { baseSlots, MATCH_VIEW, type MatchMode } from '../core/multiplayer';
import { ARTIFACT_POPUP_SECONDS, CLOUD_MATCH_SCALE, cloudHit, type GoldPopup } from '../core/battle';
import type { PlayerProfile } from '../core/types';
import { markEnemiesSeen } from '../core/enemies';
import { addExp } from '../core/experience';
import { selectedAchievementTitle } from '../core/achievements';
import { artifactTier, factoryGold, FACTORY_SECONDS, goldForKill, grantArtifact, interestOn, loadoutOf, type ArtifactDef, type DropRoll } from '../core/upgrades';
import type { Point, World } from '../core/world';
import { defaultServerUrl, GameClient } from '../net/client';
import type { MatchSnapshot, RoomInfo, ServerMessage } from '../net/protocol';
import { canvasToWorld, renderMatch } from './worldRenderer';
import { attachTouchInput } from './touchInput';
import { skullSvg } from './skullIcons';
import { avatarOf } from './avatars';
import { worldIconHtml } from './worldIcons';
import { availableWorldIds, clearDifficulty, completeLevel, unlockedDifficultyForProfile } from '../core/game';
import { showCompletionSplash } from './completionSplash';

export interface MultiplayerDeps {
  root: HTMLElement;
  levels: LevelProvider;
  world: World;
  /** Applies the theme of the world a level belongs to; no level means the default look. */
  useLevelTheme: (levelId?: string) => Promise<void>;
  profile: PlayerProfile;
  /** Called with the updated profile when a finished match clears a difficulty. */
  saveProfile: (profile: PlayerProfile) => void;
  /** Called when the player leaves multiplayer. */
  exit: () => void;
  /** Draws the player's base (no enemies) behind the menu screen just rendered. */
  showBaseBehind: () => void;
  /** The logged-in account's password, sent when joining so versus matches can be rated. */
  password: () => string | undefined;
}

const SERVER_KEY = 'word-invasion:server-url';
type Lobby = Extract<ServerMessage, { t: 'lobby' }>;

const CLASS_ICONS: Record<string, string> = { healer: '✚', chronomancer: '⏱', tank: '🛡', mage: '🧙', berserker: '🪓' };

const FEEDBACK: Record<string, string> = {
  hit: 'Hit!',
  kill: 'Destroyed!',
  missile: '🚀 Missile launched!',
  freeze: '⏱ Time frozen!',
  taunt: '🛡 All eyes on you!',
  heal: '✚ Healed!',
  swing: '🌀 Whirlwind!',
  chrono: '⏱ Time bent!',
  spell: '✨ Spell cast!',
  guard: '🛡 Fortified!',
  rampage: '🔥 Rampage! Your next shots crit!',
  cloud: '☁ Correct!',
  cloudbad: '☁ Misspelled! -1 health',
  miss: 'Wrong word',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface MatchHandlers {
  onState(s: MatchSnapshot): void;
  onFeedback(outcome: string, gold: number, exp?: number): void;
  onArtifactDrop(roll: DropRoll, pos: Point): void;
}

export function showMultiplayer(deps: MultiplayerDeps): void {
  const { root, levels, world, useLevelTheme } = deps;
  const client = new GameClient();
  let lobby: Lobby | null = null;
  let stopMatch: (() => void) | null = null;
  let matchHandlers: MatchHandlers | null = null;
  /** While a completion splash is on screen, lobby updates must not replace it. */
  let showingResult = false;
  let profile = deps.profile;
  /** Gold earned in the current match; added to the profile when the match ends or the player leaves. */
  let earned = 0;
  let earnedExp = 0;
  const commitEarnings = (interest: boolean) => {
    const bonus = interest ? interestOn(profile, earned) : 0;
    profile = { ...profile, gold: profile.gold + earned };
    profile = { ...profile, gold: profile.gold + bonus };
    const total = earned + bonus;
    profile = addExp(profile, earnedExp);
    earned = 0;
    earnedExp = 0;
    deps.saveProfile(profile);
    return { total, bonus };
  };
  const endMatchView = () => {
    stopMatch?.();
    stopMatch = null;
    matchHandlers = null;
  };

  const leave = () => {
    endMatchView();
    commitEarnings(false);
    client.send({ t: 'leave' });
    client.close();
    deps.exit();
  };

  let playerName = '';
  const titleField = () => {
    const title = selectedAchievementTitle(profile)?.title;
    return title ? { title } : {};
  };
  const passwordField = () => {
    const password = deps.password();
    return password ? { password } : {};
  };
  /** Summary of the last finished match, shown on the room screen until the next one starts. */
  let lastResult = '';
  let matchDrops: ArtifactDef[] = [];
  let pvpRating: { delta: number; rating: number } | null = null;
  let rooms: RoomInfo[] = [];

  const pvpRatingText = (rating: { delta: number; rating: number }): string =>
    rating.delta === 0
      ? `PvP rating ${rating.rating} (unrated: too far apart)`
      : `PvP rating ${rating.rating} · ${rating.delta > 0 ? '+' : ''}${rating.delta} victory points`;
  const pvpPointsText = (delta: number): string => (delta === 0 ? 'Unrated match · no victory points' : `${delta > 0 ? '+' : ''}${delta} victory points`);
  const updatePvpRating = () => {
    if (!pvpRating) return;
    const text = pvpRatingText(pvpRating);
    if (lastResult) {
      lastResult = lastResult.replace(/<p class="pvp-rating">[\s\S]*?<\/p>/, '').replace(/<\/div>$/, `<p class="pvp-rating">${escapeHtml(text)}</p></div>`);
    }
    const visibleRating = root.querySelector<HTMLElement>('.pvp-rating');
    if (visibleRating) visibleRating.textContent = text;
    const visiblePoints = root.querySelector<HTMLElement>('.level-complete-splash__points');
    if (visiblePoints) {
      visiblePoints.hidden = false;
      visiblePoints.textContent = pvpPointsText(pvpRating.delta);
    }
  };

  /** Connects with the logged-in player's name and the saved or default server, then opens the room browser. */
  async function showConnect(error = ''): Promise<void> {
    endMatchView();
    showingResult = false;
    lobby = null;
    root.innerHTML = `<div class="screen"><h1>Multiplayer</h1><p id="status"></p><p class="error" id="error"></p>
      <button id="retry" hidden>Retry</button><button id="back">Back</button></div>`;
    deps.showBaseBehind();
    const status = root.querySelector('#status')!;
    const err = root.querySelector('#error')!;
    const retry = root.querySelector<HTMLButtonElement>('#retry')!;
    root.querySelector('#back')!.addEventListener('click', leave);
    retry.addEventListener('click', () => void showConnect());
    err.textContent = error;
    status.textContent = 'Connecting…';
    const url = window.localStorage.getItem(SERVER_KEY) ?? defaultServerUrl();
    try {
      client.close();
      await client.connect(url);
    } catch (ex) {
      status.textContent = '';
      err.textContent = (ex as Error).message;
      retry.hidden = false;
      return;
    }
    playerName = deps.profile.name;
    client.onMessage = onMessage;
    client.onClose = () => void showConnect('Connection to the server was lost.');
    showBrowser();
  }
  /** Lists the open rooms (kept live by the server) and lets the player host a new one. */
  function showBrowser(error = ''): void {
    void useLevelTheme();
    endMatchView();
    showingResult = false;
    lastResult = '';
    lobby = null;
    let mode: MatchMode = 'coop';
    root.innerHTML = `<div class="screen"><h1>Rooms</h1>
      <ul class="rooms" id="rooms"></ul>
      <form class="mp-form" id="host"><h2 style="margin:0">Host a room</h2>
        <div class="modes"><button type="button" data-mode="coop" class="selected">Co-op</button><button type="button" data-mode="versus">Versus</button></div>
        <p id="mode-help" style="margin:0"></p>
        <label>Room name<input id="room" maxlength="20" required></label>
        <p class="error" id="error"></p>
        <button id="go">Host</button><button type="button" id="back">Back</button></form></div>`;
    deps.showBaseBehind();
    const help = root.querySelector('#mode-help')!;
    const describe = () => {
      help.textContent = mode === 'coop' ? 'Defend one shared base together.' : 'Defend your base and fire missiles at your rivals.';
      root.querySelectorAll<HTMLElement>('.modes button').forEach((b) => b.classList.toggle('selected', b.dataset.mode === mode));
    };
    describe();
    root.querySelectorAll<HTMLElement>('.modes button').forEach((b) =>
      b.addEventListener('click', () => {
        mode = b.dataset.mode as MatchMode;
        describe();
      }),
    );
    const room = root.querySelector<HTMLInputElement>('#room')!;
    room.value = `${playerName || 'Player'}'s room`.slice(0, 20);
    root.querySelector('#error')!.textContent = error;
    root.querySelector('#back')!.addEventListener('click', leave);
    root.querySelector('#host')!.addEventListener('submit', (e) => {
      e.preventDefault();
      client.send({ t: 'join', create: true, room: room.value, name: playerName, ...passwordField(), mode, loadout: loadoutOf(profile), avatar: avatarOf(profile), ...titleField() });
    });
    renderRooms();
    client.send({ t: 'browse' });
  }

  function renderRooms(): void {
    const ul = root.querySelector('#rooms');
    if (!ul) return;
    ul.replaceChildren();
    if (rooms.length === 0) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'No open rooms yet. Host one!';
      ul.append(li);
    }
    for (const r of rooms) {
      const li = document.createElement('li');
      const full = r.players >= r.maxPlayers;
      li.innerHTML = `<span><b>${escapeHtml(r.code)}</b> · ${r.mode === 'coop' ? 'Co-op' : 'Versus'} · host ${escapeHtml(r.host)} · ${r.players}/${r.maxPlayers}${r.inProgress ? ' · in progress' : ''}</span>`;
      const join = document.createElement('button');
      join.textContent = 'Join';
      join.disabled = full || r.inProgress;
      join.addEventListener('click', () => client.send({ t: 'join', room: r.code, name: playerName, ...passwordField(), mode: r.mode, loadout: loadoutOf(profile), avatar: avatarOf(profile), ...titleField() }));
      li.append(join);
      ul.append(li);
    }
  }
  /** Shown to everyone else when the host leaves and the room is closed. */
  function showClosed(): void {
    endMatchView();
    showingResult = false;
    lobby = null;
    client.onClose = () => {};
    root.innerHTML = `<div class="screen"><h1>Room closed</h1><p>The host left, so the room was closed.</p><button id="ok">Main menu</button></div>`;
    deps.showBaseBehind();
    root.querySelector('#ok')!.addEventListener('click', leave);
  }

  function onMessage(msg: ServerMessage): void {
    if (msg.t === 'rooms') {
      rooms = msg.rooms;
      renderRooms();
    } else if (msg.t === 'lobby') {
      lobby = msg;
      if (!showingResult && !stopMatch) void showLobby(msg);
    } else if (msg.t === 'state') {
      if (!stopMatch) startMatchView();
      matchHandlers?.onState(msg.snapshot);
    } else if (msg.t === 'feedback') {
      matchHandlers?.onFeedback(msg.outcome, msg.gold, msg.exp);
    } else if (msg.t === 'artifact-drop') {
      matchHandlers?.onArtifactDrop(msg.roll, msg.pos);
    } else if (msg.t === 'rating') {
      pvpRating = { delta: msg.delta, rating: msg.rating };
      updatePvpRating();
    } else if (msg.t === 'closed') {
      showClosed();
    } else if (msg.t === 'error') {
      const el = root.querySelector('#error');
      if (el) el.textContent = msg.message;
      else showBrowser(msg.message);
    }
  }

  async function showLobby(l: Lobby): Promise<void> {
    const isHost = l.host === l.you;
    const list = await levels.list();
    // A newer message may have arrived while the levels loaded.
    if (lobby !== l || showingResult || stopMatch) return;
    await useLevelTheme(l.levelId ?? undefined);
    if (lobby !== l || showingResult || stopMatch) return;
    root.innerHTML = `<div class="screen"><h1>${l.mode === 'coop' ? 'Co-op' : 'Versus'}</h1>
      ${lastResult}<p>Room <b>${escapeHtml(l.room)}</b></p><ul class="players"></ul>
      <div class="mp-form" id="config"></div><p class="error" id="error"></p>
      <button id="start">Start</button><button id="back">Leave</button></div>`;
    deps.showBaseBehind();
    const ul = root.querySelector('.players')!;
    for (const p of l.players) {
      const li = document.createElement('li');
      li.textContent = `${p.playerClass ? CLASS_ICONS[p.playerClass] + ' ' : ''}${p.title ? p.title + ' ' : ''}${p.name}${p.id === l.host ? ' (host)' : ''}${p.id === l.you ? ' (you)' : ''}`;
      ul.append(li);
    }
    const config = root.querySelector('#config')!;
    const start = root.querySelector<HTMLButtonElement>('#start')!;
    if (isHost) {
      const worlds = await levels.listWorlds();
      if (lobby !== l || showingResult || stopMatch) return;
      const availableIds = availableWorldIds(profile, worlds, list);
      let worldId = list.find((x) => x.id === l.levelId)?.worldId ?? availableIds[0] ?? list[0]?.worldId ?? '';
      const shownWorlds = worlds.filter((w) => availableIds.includes(w.id) || w.id === worldId);
      config.innerHTML = `<div class="level-select-row">
        <div class="world-picker"><button type="button" class="world-select-toggle" aria-expanded="false"></button><div class="world-options" hidden></div></div>
        <button type="button" class="mp-level-toggle" aria-expanded="false"></button>
        <div class="difficulty-picker"><button type="button" class="difficulty-toggle" aria-expanded="false"></button><div class="difficulty-options" hidden></div></div>
        <div class="mp-level-options" hidden></div></div>`;
      const worldToggle = config.querySelector<HTMLButtonElement>('.world-select-toggle')!;
      const worldOptions = config.querySelector<HTMLElement>('.world-options')!;
      const levelToggle = config.querySelector<HTMLButtonElement>('.mp-level-toggle')!;
      const levelOptions = config.querySelector<HTMLElement>('.mp-level-options')!;
      const toggle = config.querySelector<HTMLButtonElement>('.difficulty-toggle')!;
      const options = config.querySelector<HTMLElement>('.difficulty-options')!;
      let levelId = l.levelId ?? list.find((x) => x.worldId === worldId)?.id ?? '';
      let difficulty = l.difficulty;
      // The host may pick any difficulty unlocked across the profile.
      const allowedFor = () => unlockedDifficultyForProfile(profile);
      const send = () => client.send({ t: 'config', levelId, difficulty });
      const closeAll = () => {
        for (const [btn, panel] of [[worldToggle, worldOptions], [levelToggle, levelOptions], [toggle, options]] as const) {
          panel.hidden = true;
          btn.setAttribute('aria-expanded', 'false');
        }
      };
      const togglePanel = (btn: HTMLElement, panel: HTMLElement) => {
        const open = panel.hidden;
        closeAll();
        panel.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
      };
      const updateLevel = () => {
        const current = list.find((x) => x.id === levelId);
        levelToggle.textContent = current?.name ?? 'Level select';
        levelToggle.title = 'Level select';
        levelOptions.replaceChildren();
        for (const lv of list.filter((x) => x.worldId === worldId)) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = lv.name;
          btn.classList.toggle('selected', lv.id === levelId);
          btn.addEventListener('click', () => {
            levelId = lv.id;
            closeAll();
            updateLevel();
            updatePicker();
            send();
          });
          levelOptions.append(btn);
        }
      };
      const updateWorld = () => {
        const selected = shownWorlds.find((w) => w.id === worldId);
        worldToggle.innerHTML = worldIconHtml(worldId);
        worldToggle.title = selected ? `Selected world: ${selected.name}` : 'World';
        worldToggle.setAttribute('aria-label', selected ? `Selected world: ${selected.name}. Change world` : 'Change world');
        worldOptions.replaceChildren();
        for (const w of shownWorlds) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'world-option';
          btn.setAttribute('aria-label', w.name);
          btn.classList.toggle('selected', w.id === worldId);
          btn.innerHTML = `<span class="world-option-icon" aria-hidden="true">${worldIconHtml(w.id)}</span><span class="world-option-name">${escapeHtml(w.name)}</span>`;
          btn.addEventListener('click', () => {
            if (w.id !== worldId) {
              worldId = w.id;
              levelId = list.find((x) => x.worldId === w.id)?.id ?? levelId;
              updateLevel();
              updatePicker();
              send();
            }
            closeAll();
            updateWorld();
          });
          worldOptions.append(btn);
        }
      };
      const updatePicker = () => {
        const allowed = allowedFor();
        difficulty = Math.min(difficulty, allowed);
        const label = `Difficulty ${difficulty} (×${difficultySettings(difficulty).goldMultiplier.toFixed(1)} gold)`;
        toggle.innerHTML = skullSvg(difficulty);
        toggle.title = `${label} – change difficulty`;
        toggle.setAttribute('aria-label', `${label}. Change difficulty`);
        options.replaceChildren();
        for (let d = 1; d <= MAX_DIFFICULTY; d++) {
          const skull = document.createElement('button');
          skull.type = 'button';
          skull.className = 'skull';
          skull.innerHTML = skullSvg(d);
          skull.disabled = d > allowed;
          skull.classList.toggle('selected', d === difficulty);
          skull.title = `Difficulty ${d} (×${difficultySettings(d).goldMultiplier.toFixed(1)} gold)`;
          skull.setAttribute('aria-label', skull.title);
          skull.addEventListener('click', () => {
            difficulty = d;
            closeAll();
            updatePicker();
            send();
          });
          options.append(skull);
        }
      };
      updateWorld();
      updateLevel();
      updatePicker();
      if (difficulty !== l.difficulty || levelId !== l.levelId) send();
      worldToggle.addEventListener('click', () => togglePanel(worldToggle, worldOptions));
      levelToggle.addEventListener('click', () => togglePanel(levelToggle, levelOptions));
      toggle.addEventListener('click', () => togglePanel(toggle, options));
      start.disabled = l.players.length < 2;
      start.title = start.disabled ? 'Waiting for another player to join' : '';
      start.addEventListener('click', () => client.send({ t: 'start' }));
    } else {
      const levelName = list.find((x) => x.id === l.levelId)?.name ?? '…';
      config.innerHTML = `<p>${escapeHtml(levelName)} · difficulty ${l.difficulty}</p><p>Waiting for the host to start…</p>`;
      start.hidden = true;
    }
    root.querySelector('#back')!.addEventListener('click', () => {
      commitEarnings(false);
      client.send({ t: 'leave' });
      showBrowser();
    });
  }

  function startMatchView(): void {
    void useLevelTheme(lobby?.levelId ?? undefined);
    showingResult = false;
    lastResult = '';
    root.innerHTML = `<div class="battle"><canvas></canvas><div class="game-title"><span class="game-title-brand">Word Invasion</span>:<span class="game-title-level"></span><span class="game-title-skull"></span></div><div class="kill-count" hidden></div><div class="mp-hud"></div><div class="mp-toast"></div><p class="hint"></p></div>`;
    const titleLevel = root.querySelector('.game-title-level')!;
    const titleSkull = root.querySelector<HTMLElement>('.game-title-skull')!;
    titleSkull.title = `Difficulty ${lobby?.difficulty ?? 1}`;
    titleSkull.innerHTML = skullSvg(lobby?.difficulty ?? 1);
    const titleLevelId = lobby?.levelId;
    void Promise.all([levels.list(), levels.listWorlds()]).then(([list, worlds]) => {
      const level = list.find((l) => l.id === titleLevelId);
      if (!level) return;
      titleLevel.textContent = `${worlds.find((w) => w.id === level.worldId)?.name ?? level.worldId} – ${level.name} –`;
    });
    const canvas = root.querySelector('canvas')!;
    const hud = root.querySelector('.mp-hud')!;
    const killCount = root.querySelector<HTMLElement>('.kill-count')!;
    const updateAbilities = createAbilityBar(root.querySelector<HTMLElement>('.battle')!);
    const toast = root.querySelector<HTMLElement>('.mp-toast')!;
    root.querySelector('.hint')!.textContent = 'Esc to leave';
    let typed = '';
    let snapshot: MatchSnapshot | null = null;
    let artifactPopups: GoldPopup[] = [];
    let pendingResult: MatchSnapshot | null = null;
    let frame = 0;
    let toastTimer = 0;
    earned = 0;
    const settings = difficultySettings(lobby?.difficulty ?? 1);
    const names: Record<string, string> = {};
    let factoryClock = 0;
    let lastDraw = performance.now();
    matchDrops = [];
    pvpRating = null;

    const draw = (now: number) => {
      const dt = Math.min(Math.max((now - lastDraw) / 1000, 0), 0.1);
      factoryClock += dt;
      lastDraw = now;
      artifactPopups = artifactPopups.map((popup) => ({ ...popup, ttl: popup.ttl - dt })).filter((popup) => popup.ttl > 0);
      if (snapshot && !snapshot.over) {
        while (factoryClock >= FACTORY_SECONDS) {
          factoryClock -= FACTORY_SECONDS;
          earned += factoryGold(profile);
        }
      }
      if (snapshot) {
        const s = snapshot;
        updateAbilities(s.abilities);
        killCount.hidden = !s.enemyProgress;
        if (s.enemyProgress) killCount.textContent = `${s.enemyProgress.killed}/${s.enemyProgress.total}`;
        const slots = baseSlots(s.players.length);
        const you = lobby?.you;
        renderMatch(canvas, world, {
          mine: artifactPopups.length > 0 ? { ...s.battle, popups: [...s.battle.popups, ...artifactPopups] } : s.battle,
          shared: s.mode === 'coop',
          typed,
          gold: profile.gold + earned,
          names,
          time: now / 1000,
          bases: s.players.map((p, i) => ({
            id: p.id,
            name: p.name,
            slot: slots[i]!,
            wall: p.loadout.wall,
            houses: p.loadout.houses,
            laser: p.loadout.laser,
            missile: p.loadout.missile,
            ...(p.loadout.artifacts ? { artifacts: p.loadout.artifacts } : {}),
            health: p.health,
            maxHealth: p.maxHealth,
            ...(p.buffs ? { buffs: p.buffs } : {}),
            you: p.id === you,
            ...(p.avatar ? { avatar: p.avatar } : {}),
            ...(p.playerClass ? { classIcon: CLASS_ICONS[p.playerClass]! } : {}),
            ...(s.mode === 'versus' ? { battle: p.id === you ? s.battle : s.rivals.find((r) => r.id === p.id)?.battle } : {}),
            ...(p.id !== you && p.attack && loadoutOf(profile).missile > 0 ? { attack: p.attack.prompt } : {}),
            ...(p.id !== you && p.spells.length > 0 ? { spells: p.spells.map((sp) => ({ text: sp.prompt, spell: sp.spell })) } : {}),
          })),
        });
      }
      if (pendingResult && artifactPopups.length === 0) {
        const result = pendingResult;
        pendingResult = null;
        void showResult(result);
        return;
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') leave();
      else if (e.key === 'Enter') {
        if (typed) client.send({ t: 'answer', text: typed });
        typed = '';
      } else if (e.key === 'Backspace') typed = typed.slice(0, -1);
      else if (e.key.length === 1) typed += e.key;
      else return;
      e.preventDefault();
    };
    canvas.addEventListener('pointerdown', (ev) => {
      if (!snapshot || snapshot.over) return;
      const hit = cloudHit(snapshot.battle, canvasToWorld(canvas, MATCH_VIEW, ev.clientX, ev.clientY), CLOUD_MATCH_SCALE);
      if (hit) client.send({ t: 'click', enemy: hit.enemyId, index: hit.index });
    });
    document.addEventListener('keydown', onKey);
    attachTouchInput(root.querySelector<HTMLElement>('.battle')!, {
      onText: (text) => (typed = text),
      onSubmit: () => {
        if (typed) client.send({ t: 'answer', text: typed });
        typed = '';
      },
      onPause: leave,
      pauseIcon: '✕',
    });

    stopMatch = () => {
      cancelAnimationFrame(frame);
      clearTimeout(toastTimer);
      document.removeEventListener('keydown', onKey);
    };

    matchHandlers = {
      onFeedback(outcome, gold, exp) {
        if (exp) earnedExp += exp;
        if (gold > 0) earned += goldForKill(profile, gold, settings.goldMultiplier);
        toast.textContent = FEEDBACK[outcome] ?? '';
        clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => (toast.textContent = ''), 900);
      },
      onArtifactDrop(roll, pos) {
        const drop = grantArtifact(profile, roll);
        if (!drop) return;
        profile = drop.profile;
        matchDrops.push(drop.artifact);
        deps.saveProfile(profile);
        artifactPopups.push({ pos, amount: 0, icon: drop.artifact.icon, tier: artifactTier(drop.artifact), ttl: ARTIFACT_POPUP_SECONDS });
      },
      onState(s) {
        snapshot = s;
        // Every enemy in the shared battle counts as met by all participants.
        const seen = markEnemiesSeen(profile, s.battle.enemies.map((e) => e.type));
        if (seen !== profile) {
          profile = seen;
          deps.saveProfile(profile);
        }
        for (const p of s.players) names[p.id] = p.name;
        hud.replaceChildren(
          ...s.players.map((p) => {
            const card = document.createElement('div');
            card.className = `mp-card${p.id === lobby?.you ? ' you' : ''}${p.health <= 0 ? ' out' : ''}`;
            const hearts = '♥'.repeat(p.health) + '♡'.repeat(Math.max(0, p.maxHealth - p.health));
            card.innerHTML = `<div></div><div class="hearts">${hearts}</div><div></div>`;
            card.children[0]!.textContent = `${p.playerClass ? CLASS_ICONS[p.playerClass] + ' ' : ''}${p.title ? p.title + ' ' : ''}${p.name}`;
            card.children[2]!.textContent = s.mode === 'coop' ? `${p.kills} kills` : `🚀 ${p.missilesSent} · ${p.kills} kills`;
            return card;
          }),
        );
        if (s.over) {
          if (artifactPopups.length > 0) pendingResult = s;
          else void showResult(s);
        }
      },
    };
  }

  async function showResult(s: MatchSnapshot): Promise<void> {
    endMatchView();
    const winner = s.players.find((p) => p.id === s.over!.winner);
    // Co-op: everyone on the winning team clears it; versus: the survivor does.
    const won = s.mode === 'coop' ? s.over!.winner !== null : winner?.id === lobby?.you;
    let { total, bonus } = commitEarnings(won);
    let firstClearGold = 0;
    const drops = s.mode === 'coop' ? matchDrops : [];
    if (won && lobby?.levelId) {
      const cleared = clearDifficulty(profile, lobby.levelId, lobby.difficulty);
      profile = cleared.profile;
      firstClearGold = cleared.goldReward;
      total += firstClearGold;
      deps.saveProfile(profile);
      const levelId = lobby.levelId;
      void levels.get(levelId).then((played) => {
        if (!played) return;
        profile = completeLevel(profile, played);
        deps.saveProfile(profile);
      });
    }
    const message =
      s.mode === 'coop'
        ? s.over!.winner ? 'Victory! The base held.' : 'The base has fallen!'
        : winner ? (winner.id === lobby?.you ? 'You win!' : `${winner.name} wins!`) : 'Everyone fell!';
    const rows = s.players.map((p) => `<li>${escapeHtml(p.name)}: ${p.kills} kills${s.mode === 'versus' ? `, ${p.missilesSent} missiles` : ''}</li>`).join('');
    const earningNotes = [bonus > 0 ? `${bonus} interest` : '', firstClearGold > 0 ? `${firstClearGold} first-clear bonus` : ''].filter(Boolean);
    const goldLine = `<p class="gold"><span class="coin"></span>+${total} gold${earningNotes.length ? ` (incl. ${earningNotes.join(', ')})` : ''}</p>`;
    // The room screen shows the result so the host can start the next game straight away.
    const dropLines = drops.map((a) => `<p class="artifact-drop${a.mythic ? ' mythic' : a.epic ? ' epic' : a.common ? ' common' : ''}">Artifact found: ${a.icon} ${escapeHtml(a.name)}! ${escapeHtml(a.description)}</p>`).join('');
    lastResult = `<div class="result level-complete-details"><h2>${message}</h2>${goldLine}${dropLines}<ul class="results">${rows}</ul></div>`;
    updatePvpRating();
    {
      showingResult = true;
      const points = s.mode === 'versus' && pvpRating ? pvpPointsText(pvpRating.delta) : undefined;
      await showCompletionSplash(root, {
        outcome: won ? 'win' : 'loss',
        ...(points ? { points } : {}),
      });
      if (!showingResult) return;
    }
    showingResult = false;
    if (lobby) void showLobby(lobby);
  }

  showConnect();
}
