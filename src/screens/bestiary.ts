import { type EnemyType } from '../core/battle';
import { ENEMY_INFO, enemyStats } from '../core/enemies';
import type { PlayerProfile } from '../core/types';
import { drawEnemyIcon } from '../ui/worldRenderer';
import { root } from '../app/context';
import { showBaseBehind, showIntro } from './intro';

/** Every enemy type; ones the player hasn't met yet are greyed out and can't be opened. */
export function showBestiary(profile: PlayerProfile, selected?: EnemyType): void {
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
