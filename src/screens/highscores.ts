import type { PlayerProfile } from '../core/types';
import { httpServerUrl } from '../net/client';
import { fetchHighscores } from '../storage/accountSync';
import { root } from '../app/context';
import { showBaseBehind, showIntro } from './intro';

/** Top 10 players: highest difficulty beaten, then upgrade percentage. */
export async function showHighscores(profile: PlayerProfile): Promise<void> {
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
