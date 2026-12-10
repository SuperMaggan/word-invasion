import { hardestWords } from '../core/stats';
import { playerStats } from '../core/playerStats';
import type { PlayerProfile } from '../core/types';
import { levels, root } from '../app/context';
import { showBaseBehind, showIntro } from './intro';

export async function showStatistics(profile: PlayerProfile): Promise<void> {
  const list = await levels.list();
  const names = new Map(list.map((l) => [l.id, l.name]));
  const hardest = hardestWords(profile, 10);
  root.innerHTML = `<div class="screen"><h1>Statistics</h1><h2>Player</h2><div id="player" class="player-stats"></div><h2>Hardest words</h2><table class="stats" id="words"></table><h2>Levels</h2><table class="stats" id="levels"></table><button id="back">Back</button></div>`;
  const player = root.querySelector('#player')!;
  for (const group of playerStats(profile)) {
    const panel = document.createElement('section');
    panel.className = `stat-panel stat-${group.title.toLowerCase()}`;
    const title = document.createElement('h3');
    title.textContent = group.title;
    const tiles = document.createElement('div');
    tiles.className = 'stat-tiles';
    for (const { label, value } of group.rows) {
      const tile = document.createElement('div');
      tile.className = `stat-tile${value === '-' || value === 'None' || value === 'No reduction' ? ' off' : ''}`;
      const v = document.createElement('strong');
      v.textContent = value;
      const l = document.createElement('span');
      l.textContent = label;
      tile.append(v, l);
      tiles.append(tile);
    }
    panel.append(title, tiles);
    player.append(panel);
  }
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
