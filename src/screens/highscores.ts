import type { PlayerProfile } from '../core/types';
import { CLASSES } from '../core/upgrades';
import { httpServerUrl } from '../net/client';
import { fetchHighscores, type Highscore } from '../storage/accountSync';
import { root } from '../app/context';
import { showBaseBehind, showIntro } from './intro';

type Board = 'difficulty' | 'upgrade' | 'pvp';

const BOARD_SIZE = 10;

const BOARDS: { id: Board; name: string; header: string; value: (s: Highscore) => string; rank: (a: Highscore, b: Highscore) => number; include: (s: Highscore) => boolean }[] = [
  {
    id: 'difficulty',
    name: 'Difficulty beaten',
    header: 'Difficulty',
    value: (s) => String(s.difficulty),
    rank: (a, b) => b.difficulty - a.difficulty || b.upgradePercent - a.upgradePercent,
    include: (s) => s.difficulty > 0,
  },
  {
    id: 'upgrade',
    name: 'Upgrade',
    header: 'Upgraded',
    value: (s) => `${s.upgradePercent}%`,
    rank: (a, b) => b.upgradePercent - a.upgradePercent || b.difficulty - a.difficulty,
    include: (s) => s.upgradePercent > 0,
  },
  {
    id: 'pvp',
    name: 'PvP',
    header: 'Rating',
    value: (s) => String(s.pvpRating),
    rank: (a, b) => (b.pvpRating ?? 0) - (a.pvpRating ?? 0),
    include: (s) => s.pvpRating !== null,
  },
];

/** Top 10 players, in one tab per ranking. */
export async function showHighscores(profile: PlayerProfile, tab: Board = 'difficulty', loaded?: Highscore[]): Promise<void> {
  root.innerHTML = '<div class="screen"><h1>Highscores</h1><div class="tabs"></div><div class="hs-board"><p id="hs-status">Loading…</p><table id="hs-table" class="highscores" hidden><thead><tr></tr></thead><tbody></tbody></table></div><button id="back">Back</button></div>';
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  showBaseBehind(profile);
  const tabs = root.querySelector('.tabs')!;
  const status = root.querySelector('#hs-status')!;
  try {
    const scores = loaded ?? (await fetchHighscores(httpServerUrl()));
    for (const board of BOARDS) {
      const btn = document.createElement('button');
      btn.textContent = board.name;
      btn.className = `tab${board.id === tab ? ' selected' : ''}`;
      btn.addEventListener('click', () => void showHighscores(profile, board.id, scores));
      tabs.append(btn);
    }
    const board = BOARDS.find((b) => b.id === tab)!;
    const ranked = scores
      .filter(board.include)
      .sort((a, b) => board.rank(a, b) || a.name.localeCompare(b.name))
      .slice(0, BOARD_SIZE);
    if (ranked.length === 0) {
      status.textContent = scores.length === 0 ? 'No scores yet. Log in to get on the list!' : 'Nobody on this list yet.';
      return;
    }
    status.remove();
    const table = root.querySelector<HTMLTableElement>('#hs-table')!;
    table.hidden = false;
    table.tHead!.rows[0]!.innerHTML = `<th>#</th><th>Player</th><th>${board.header}</th>`;
    ranked.forEach((s, i) => {
      const row = table.tBodies[0]!.insertRow();
      row.insertCell().textContent = String(i + 1);
      const cls = CLASSES.find((c) => c.id === s.playerClass);
      const nameCell = row.insertCell();
      nameCell.textContent = `${cls?.icon ?? '👶'} ${s.name}${s.title ? ` · ${s.title}` : ''}`;
      nameCell.title = [cls?.name, s.title].filter(Boolean).join(' · ') || 'No class yet';
      row.insertCell().textContent = board.value(s);
    });
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Could not load the highscores.';
  }
}
