import type { LevelProvider } from '../levels/levelProvider';
import { difficultySettings, MAX_DIFFICULTY } from '../core/difficulty';
import { baseSlots, type MatchMode } from '../core/multiplayer';
import type { PlayerProfile } from '../core/types';
import { factoryGold, FACTORY_SECONDS, goldForKill, interestOn, loadoutOf } from '../core/upgrades';
import type { World } from '../core/world';
import { defaultServerUrl, GameClient } from '../net/client';
import type { MatchSnapshot, RoomInfo, ServerMessage } from '../net/protocol';
import { renderMatch } from './worldRenderer';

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
}

const SERVER_KEY = 'word-invasion:server-url';
type Lobby = Extract<ServerMessage, { t: 'lobby' }>;

const CLASS_ICONS: Record<string, string> = { healer: '✚', chronomancer: '⏱', tank: '🛡' };

const FEEDBACK: Record<string, string> = {
  hit: 'Hit!',
  kill: 'Destroyed!',
  missile: '🚀 Missile launched!',
  freeze: '⏱ Time frozen!',
  taunt: '🛡 All eyes on you!',
  heal: '✚ Healed!',
  miss: 'Wrong word',
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface MatchHandlers {
  onState(s: MatchSnapshot): void;
  onFeedback(outcome: string, gold: number): void;
}

export function showMultiplayer(deps: MultiplayerDeps): void {
  const { root, levels, world, useLevelTheme } = deps;
  const client = new GameClient();
  let lobby: Lobby | null = null;
  let stopMatch: (() => void) | null = null;
  let matchHandlers: MatchHandlers | null = null;
  /** While a result is on screen, lobby updates must not replace it. */
  let showingResult = false;
  let profile = deps.profile;
  /** Gold earned in the current match; added to the profile when the match ends or the player leaves. */
  let earned = 0;
  const commitEarnings = (interest: boolean) => {
    profile = { ...profile, gold: profile.gold + earned };
    const bonus = interest ? interestOn(profile) : 0;
    profile = { ...profile, gold: profile.gold + bonus };
    const total = earned + bonus;
    earned = 0;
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
  /** Summary of the last finished match, shown on the room screen until the next one starts. */
  let lastResult = '';
  let rooms: RoomInfo[] = [];

  function showConnect(error = ''): void {
    endMatchView();
    showingResult = false;
    lobby = null;
    root.innerHTML = `<div class="screen"><h1>Multiplayer</h1><form class="mp-form">
      <label>Your name<input id="name" maxlength="20" required></label>
      <label>Server<input id="server"></label>
      <p class="error" id="error"></p>
      <button id="go">Connect</button><button type="button" id="back">Back</button></form></div>`;
    const name = root.querySelector<HTMLInputElement>('#name')!;
    const server = root.querySelector<HTMLInputElement>('#server')!;
    const err = root.querySelector('#error')!;
    name.value = playerName || (deps.profile.name === 'Player' ? '' : deps.profile.name);
    server.value = window.localStorage.getItem(SERVER_KEY) ?? defaultServerUrl();
    err.textContent = error;
    root.querySelector('#back')!.addEventListener('click', leave);
    root.querySelector('form')!.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = 'Connecting…';
      try {
        client.close();
        await client.connect(server.value.trim());
      } catch (ex) {
        err.textContent = (ex as Error).message;
        return;
      }
      window.localStorage.setItem(SERVER_KEY, server.value.trim());
      playerName = name.value.trim();
      client.onMessage = onMessage;
      client.onClose = () => showConnect('Connection to the server was lost.');
      showBrowser();
    });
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
    root.querySelector('#back')!.addEventListener('click', () => {
      client.send({ t: 'leave' });
      showConnect();
    });
    root.querySelector('#host')!.addEventListener('submit', (e) => {
      e.preventDefault();
      client.send({ t: 'join', create: true, room: room.value, name: playerName, mode, loadout: loadoutOf(profile) });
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
      join.addEventListener('click', () => client.send({ t: 'join', room: r.code, name: playerName, mode: r.mode, loadout: loadoutOf(profile) }));
      li.append(join);
      ul.append(li);
    }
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
      matchHandlers?.onFeedback(msg.outcome, msg.gold);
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
    const ul = root.querySelector('.players')!;
    for (const p of l.players) {
      const li = document.createElement('li');
      li.textContent = `${p.name}${p.id === l.host ? ' (host)' : ''}${p.id === l.you ? ' (you)' : ''}`;
      ul.append(li);
    }
    const config = root.querySelector('#config')!;
    const start = root.querySelector<HTMLButtonElement>('#start')!;
    if (isHost) {
      config.innerHTML = `<label>Level<select id="level"></select></label><label>Difficulty<select id="difficulty"></select></label>`;
      const levelSel = config.querySelector<HTMLSelectElement>('#level')!;
      const diffSel = config.querySelector<HTMLSelectElement>('#difficulty')!;
      // The host may pick any difficulty already cleared on the chosen level, or the easiest if none.
      const fillDifficulties = (selected: number) => {
        const allowed = Math.min(MAX_DIFFICULTY, Math.max(1, profile.difficultyCleared[levelSel.value] ?? 0));
        diffSel.replaceChildren();
        for (let d = 1; d <= allowed; d++) diffSel.append(new Option(`Difficulty ${d}`, String(d), false, d === Math.min(selected, allowed)));
      };
      for (const lv of list) levelSel.append(new Option(lv.name, lv.id, false, lv.id === l.levelId));
      fillDifficulties(l.difficulty);
      const send = () => client.send({ t: 'config', levelId: levelSel.value, difficulty: Number(diffSel.value) });
      if (Number(diffSel.value) !== l.difficulty) send();
      levelSel.addEventListener('change', () => {
        fillDifficulties(Number(diffSel.value));
        send();
      });
      diffSel.addEventListener('change', send);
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
    root.innerHTML = `<div class="battle"><canvas></canvas><div class="mp-hud"></div><div class="mp-toast"></div><p class="hint"></p></div>`;
    const canvas = root.querySelector('canvas')!;
    const hud = root.querySelector('.mp-hud')!;
    const toast = root.querySelector<HTMLElement>('.mp-toast')!;
    root.querySelector('.hint')!.textContent = 'Type the translation and press Enter · Esc to leave';
    let typed = '';
    let snapshot: MatchSnapshot | null = null;
    let frame = 0;
    let toastTimer = 0;
    earned = 0;
    const settings = difficultySettings(lobby?.difficulty ?? 1);
    const names: Record<string, string> = {};
    let factoryClock = 0;
    let lastDraw = performance.now();

    const draw = (now: number) => {
      factoryClock += Math.min((now - lastDraw) / 1000, 0.1);
      lastDraw = now;
      if (snapshot && !snapshot.over) {
        while (factoryClock >= FACTORY_SECONDS) {
          factoryClock -= FACTORY_SECONDS;
          earned += factoryGold(profile);
        }
      }
      if (snapshot) {
        const s = snapshot;
        const slots = baseSlots(s.players.length);
        const you = lobby?.you;
        renderMatch(canvas, world, {
          mine: s.battle,
          shared: s.mode === 'coop',
          typed,
          gold: profile.gold + earned,
          enemiesLeft: s.enemiesLeft,
          names,
          time: now / 1000,
          bases: s.players.map((p, i) => ({
            id: p.id,
            name: p.name,
            slot: slots[i]!,
            wall: p.loadout.wall,
            houses: p.loadout.houses,
            laser: p.loadout.laser,
            health: p.health,
            maxHealth: p.maxHealth,
            you: p.id === you,
            ...(s.mode === 'versus' ? { battle: p.id === you ? s.battle : s.rivals.find((r) => r.id === p.id)?.battle } : {}),
            ...(p.id !== you && p.attack ? { tag: { text: p.attack.prompt, kind: 'attack' as const } } : {}),
            ...(p.id !== you && p.heal ? { tag: { text: p.heal.prompt, kind: 'heal' as const } } : {}),
          })),
        });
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
    document.addEventListener('keydown', onKey);

    stopMatch = () => {
      cancelAnimationFrame(frame);
      clearTimeout(toastTimer);
      document.removeEventListener('keydown', onKey);
    };

    matchHandlers = {
      onFeedback(outcome, gold) {
        if (gold > 0) earned += goldForKill(profile, gold, settings.goldMultiplier);
        toast.textContent = FEEDBACK[outcome] ?? '';
        clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => (toast.textContent = ''), 900);
      },
      onState(s) {
        snapshot = s;
        for (const p of s.players) names[p.id] = p.name;
        hud.replaceChildren(
          ...s.players.map((p) => {
            const card = document.createElement('div');
            card.className = `mp-card${p.id === lobby?.you ? ' you' : ''}${p.health <= 0 ? ' out' : ''}`;
            const hearts = '♥'.repeat(p.health) + '♡'.repeat(Math.max(0, p.maxHealth - p.health));
            card.innerHTML = `<div></div><div class="hearts">${hearts}</div><div></div>`;
            card.children[0]!.textContent = `${p.playerClass ? CLASS_ICONS[p.playerClass] + ' ' : ''}${p.name}`;
            card.children[2]!.textContent = s.mode === 'coop' ? `${p.kills} kills` : `🚀 ${p.missilesSent} · ${p.kills} kills`;
            return card;
          }),
        );
        if (s.over) showResult(s);
      },
    };
  }

  function showResult(s: MatchSnapshot): void {
    endMatchView();
    const winner = s.players.find((p) => p.id === s.over!.winner);
    // Co-op: everyone on the winning team clears it; versus: the survivor does.
    const won = s.mode === 'coop' ? s.over!.winner !== null : winner?.id === lobby?.you;
    const { total, bonus } = commitEarnings(won);
    if (won && lobby?.levelId) {
      const cleared = Math.max(profile.difficultyCleared[lobby.levelId] ?? 0, lobby.difficulty);
      profile = { ...profile, difficultyCleared: { ...profile.difficultyCleared, [lobby.levelId]: cleared } };
      deps.saveProfile(profile);
    }
    const message =
      s.mode === 'coop'
        ? s.over!.winner ? 'Victory! The base held.' : 'The base has fallen!'
        : winner ? (winner.id === lobby?.you ? 'You win!' : `${winner.name} wins!`) : 'Everyone fell!';
    const rows = s.players.map((p) => `<li>${escapeHtml(p.name)}: ${p.kills} kills${s.mode === 'versus' ? `, ${p.missilesSent} missiles` : ''}</li>`).join('');
    const goldLine = `<p class="gold"><span class="coin"></span>+${total} gold${bonus > 0 ? ` (incl. ${bonus} interest)` : ''}</p>`;
    // The room screen shows the result so the host can start the next game straight away.
    lastResult = `<div class="result"><h2>${message}</h2>${goldLine}<ul class="results">${rows}</ul></div>`;
    showingResult = false;
    if (lobby) void showLobby(lobby);
  }

  showConnect();
}
