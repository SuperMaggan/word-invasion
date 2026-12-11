import { ACHIEVEMENTS, selectAchievementTitle, updateAchievements } from '../core/achievements';
import type { PlayerProfile } from '../core/types';
import { repo, root } from '../app/context';
import { showBaseBehind, showIntro } from './intro';

export function showAchievements(initial: PlayerProfile): void {
  const profile = updateAchievements(initial);
  if (profile !== initial) void repo.save(profile);
  root.innerHTML = `<div class="screen"><h1>Achievements &amp; titles</h1><p>Earn achievements as you play, then choose a title to display above your base.</p><div class="achievement-list"></div><p class="achievement-status" role="status"></p><button id="back">Back</button></div>`;
  const list = root.querySelector('.achievement-list')!;
  const status = root.querySelector<HTMLElement>('.achievement-status')!;
  const earned = new Set(profile.achievementIds ?? []);
  for (const achievement of ACHIEVEMENTS) {
    const unlocked = earned.has(achievement.id);
    const selected = profile.selectedTitleId === achievement.id;
    const row = document.createElement('section');
    row.className = `achievement${unlocked ? ' unlocked' : ' locked'}`;
    const info = document.createElement('div');
    info.className = 'achievement-info';
    const name = document.createElement('strong');
    name.textContent = achievement.name;
    const description = document.createElement('span');
    description.textContent = achievement.description;
    const title = document.createElement('small');
    title.textContent = `Title: ${achievement.title}`;
    info.append(name, description, title);
    const choose = document.createElement('button');
    choose.type = 'button';
    choose.textContent = unlocked ? (selected ? 'Selected' : 'Use title') : 'Locked';
    choose.disabled = !unlocked || selected;
    choose.addEventListener('click', () => saveTitle(achievement.id));
    row.append(info, choose);
    list.append(row);
  }
  const clear = document.createElement('button');
  clear.type = 'button';
  clear.className = 'hide-title';
  clear.textContent = 'Hide title';
  clear.disabled = !profile.selectedTitleId;
  clear.addEventListener('click', () => saveTitle(null));
  root.querySelector('#back')!.before(clear);
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  showBaseBehind(profile);

  function saveTitle(id: string | null): void {
    const next = selectAchievementTitle(profile, id);
    if (next === profile) return;
    void repo.save(next).then(
      () => showAchievements(next),
      (error: unknown) => {
        status.textContent = error instanceof Error ? error.message : 'Could not save your title.';
      },
    );
  }
}
