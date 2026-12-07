import type { LevelProvider } from '../levels/levelProvider';
import { MAX_DIFFICULTY } from '../core/difficulty';
import type { MatchMode } from '../core/multiplayer';
import type { PlayerProfile } from '../core/types';
import type { World } from '../core/world';
import { defaultServerUrl, GameClient } from '../net/client';
import type { MatchSnapshot, ServerMessage } from '../net/protocol';
import { renderWorld } from './worldRenderer';

export interface MultiplayerDeps {
  root: HTMLElement;
  levels: LevelProvider;
  world: World;
  profile: PlayerProfile;
  /** Called with the updated profile when a finished match clears a difficulty. */
  saveProfile: (profile: PlayerProfile) => void;
  /** Called when the player leaves multiplayer. */
  exit: () => void;
}

const SERVER_KEY = 'word-invasion:server-url';
type Lobby = Extract<ServerMessage, { t: 'lobby' }>;

const FEEDBACK: Record<string, string> = { hit: 'Hit!', kill: 'Destroyed!', missile: '🚀 Missile launched!', miss: 'Wrong word' };

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

interface MatchHandlers {
  onState(s: MatchSnapshot): void;
  onFeedback(outcome: string): void;
}

export function showMultiplayer(deps: MultiplayerDeps): void {
  const { root, levels, world } = deps;
  const client = new GameClient();
  let lobby: Lobby | null = null;
  let stopMatch: (() => void) | null = null;
  let matchHandlers: MatchHandlers | null = null;
  /** While a result is on screen, lobby updates must not replace it. */
  let showingResult = false;
  let profile = deps.profile;
  const endMatchView = () => {
    stopMatch?.();
    stopMatch = null;
    matchHandlers = null;
  };

  const leave = () => {
    endMatchView();
    client.send({ t: 'leave' });
    client.close();
    deps.exit();
  };

  function showConnect(error = ''): void {
    endMatchView();
    showingResult = false;
    let mode: MatchMode = 'coop';
    root.innerHTML = `<div class="screen"><h1>Multiplayer</h1><form class="mp-form">
      <div class="modes"><button type="button" data-mode="coop" class="selected">Co-op</button><button type="button" data-mode="versus">Versus</button></div>
      <p id="mode-help" style="margin:0"></p>
      <label>Your name<input id="name" maxlength="20" required></label>
      <label>Room<input id="room" maxlength="20" placeholder="Same room name as your friend" required></label>
      <label>Server<input id="server"></label>
      <p class="error" id="error"></p>
      <button id="go">Join</button><button type="button" id="back">Back</button></form></div>`;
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
    const name = root.querySelector<HTMLInputElement>('#name')!;
    const room = root.querySelector<HTMLInputElement>('#room')!;
    const server = root.querySelector<HTMLInputElement>('#server')!;
    const err = root.querySelector('#error')!;
    name.value = deps.profile.name === 'Player' ? '' : deps.profile.name;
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
      client.onMessage = onMessage;
      client.onClose = () => showConnect('Connection to the server was lost.');
      client.send({ t: 'join', room: room.value, name: name.value, mode });
    });
  }

  function onMessage(msg: ServerMessage): void {
    if (msg.t === 'lobby') {
      lobby = msg;
      if (!showingResult && !stopMatch) void showLobby(msg);
    } else if (msg.t === 'state') {
      if (!stopMatch) startMatchView();
      matchHandlers?.onState(msg.snapshot);
    } else if (msg.t === 'feedback') {
      matchHandlers?.onFeedback(msg.outcome);
    } else if (msg.t === 'error') {
      const el = root.querySelector('#error');
      if (el) el.textContent = msg.message;
      else showConnect(msg.message);
    }
  }

  async function showLobby(l: Lobby): Promise<void> {
    const isHost = l.host === l.you;
    const list = await levels.list();
    // A newer message may have arrived while the levels loaded.
    if (lobby !== l || showingResult || stopMatch) return;
    root.innerHTML = `<div class="screen"><h1>${l.mode === 'coop' ? 'Co-op' : 'Versus'}</h1>
      <p>Room <b>${escapeHtml(l.room)}</b></p><ul class="players"></ul>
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
      start.addEventListener('click', () => client.send({ t: 'start' }));
    } else {
      const levelName = list.find((x) => x.id === l.levelId)?.name ?? '…';
      config.innerHTML = `<p>${escapeHtml(levelName)} · difficulty ${l.difficulty}</p><p>Waiting for the host to start…</p>`;
      start.hidden = true;
    }
    root.querySelector('#back')!.addEventListener('click', leave);
  }

  function startMatchView(): void {
    showingResult = false;
    root.innerHTML = `<div class="battle"><canvas></canvas><div class="mp-hud"></div><div class="mp-toast"></div><p class="hint"></p></div>`;
    const canvas = root.querySelector('canvas')!;
    const hud = root.querySelector('.mp-hud')!;
    const toast = root.querySelector<HTMLElement>('.mp-toast')!;
    root.querySelector('.hint')!.textContent = 'Type the translation and press Enter · Esc to leave';
    let typed = '';
    let snapshot: MatchSnapshot | null = null;
    let frame = 0;
    let toastTimer = 0;

    const draw = (now: number) => {
      if (snapshot) renderWorld(canvas, world, { battle: snapshot.battle, typed, houses: 0, wall: 0, refinery: 0, time: now / 1000 });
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
      onFeedback(outcome) {
        toast.textContent = FEEDBACK[outcome] ?? '';
        clearTimeout(toastTimer);
        toastTimer = window.setTimeout(() => (toast.textContent = ''), 900);
      },
      onState(s) {
        snapshot = s;
        hud.replaceChildren(
          ...s.players.map((p) => {
            const card = document.createElement('div');
            card.className = `mp-card${p.id === lobby?.you ? ' you' : ''}${p.health <= 0 ? ' out' : ''}`;
            const hearts = '♥'.repeat(p.health) + '♡'.repeat(Math.max(0, p.maxHealth - p.health));
            card.innerHTML = `<div></div><div class="hearts">${s.mode === 'versus' ? hearts : ''}</div><div></div>`;
            card.children[0]!.textContent = p.name;
            card.children[2]!.textContent = s.mode === 'coop' ? `${p.kills} kills` : `🚀 ${p.missilesSent} · ${p.kills} kills`;
            if (p.attack && p.id !== lobby?.you) {
              const attack = document.createElement('div');
              attack.className = 'attack';
              attack.textContent = `🎯 ${p.attack.prompt}`;
              card.append(attack);
            }
            return card;
          }),
        );
        if (s.over) showResult(s);
      },
    };
  }

  function showResult(s: MatchSnapshot): void {
    endMatchView();
    showingResult = true;
    const winner = s.players.find((p) => p.id === s.over!.winner);
    // Co-op: everyone on the winning team clears it; versus: the survivor does.
    const won = s.mode === 'coop' ? s.over!.winner !== null : winner?.id === lobby?.you;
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
    root.innerHTML = `<div class="screen"><h1>${message}</h1><ul class="players">${rows}</ul><button id="lobby">Back to lobby</button><button id="leave">Leave</button></div>`;
    root.querySelector('#lobby')!.addEventListener('click', () => {
      showingResult = false;
      if (lobby) void showLobby(lobby);
    });
    root.querySelector('#leave')!.addEventListener('click', leave);
  }

  showConnect();
}
