import { findContinueLevelId } from '../core/game';
import { difficultySettings, MAX_DIFFICULTY } from '../core/difficulty';
import type { PlayerProfile } from '../core/types';
import { worldIconHtml } from '../ui/worldIcons';
import { skullSvg } from '../ui/skullIcons';
import { playableDifficulty, SELECTED_WORLD_KEY, levels, root, state, selectedDifficulty, useWorldTheme } from '../app/context';
import { startLevel } from './game';
import { showBaseBehind, showIntro } from './intro';

export async function showWeekSelect(profile: PlayerProfile, worldId: string): Promise<void> {
  state.selectedWorldId = worldId;
  window.localStorage.setItem(SELECTED_WORLD_KEY, worldId);
  await useWorldTheme(worldId);
  const worlds = await levels.listWorlds();
  const weeks = (await levels.list()).filter((l) => l.worldId === worldId);
  const currentId = findContinueLevelId(profile, weeks);
  const currentIndex = currentId ? weeks.findIndex((w) => w.id === currentId) : weeks.length;

  const title = worlds.find((w) => w.id === worldId)?.name ?? worldId;
  root.innerHTML = `<div class="screen week-select"><h1></h1><div id="items" class="items week-list-panel"></div><button id="back">Back</button></div>`;
  root.querySelector('h1')!.className = 'world-title';
  root.querySelector('h1')!.innerHTML = `<span class="world-title-icon">${worldIconHtml(worldId)}</span>`;
  root.querySelector('h1')!.append(title);
  showBaseBehind(profile);
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  const items = root.querySelector('#items')!;
  weeks.forEach(({ id, name, week }, i) => {
    const row = document.createElement('div');
    row.className = 'week-row';
    const btn = document.createElement('button');
    const completed = profile.progress[id]?.completed;
    const levelName = name.startsWith('Arc ') ? name : `Week ${week}`;
    btn.textContent = `${i === currentIndex && !completed ? '→ ' : ''}${levelName}${completed ? ' ✓' : ''}`;
    // Every week can be picked, whether or not the earlier ones are completed.
    const locked = false;
    btn.disabled = locked;
    if (i === currentIndex) btn.style.fontWeight = 'bold';
    const cleared = profile.difficultyCleared[id] ?? 0;
    const unlocked = playableDifficulty(profile);
    const chosenDifficulty = () => Math.min(selectedDifficulty.get(id) ?? unlocked, unlocked);
    btn.addEventListener('click', () => void startLevel(profile, id, chosenDifficulty()));
    row.append(btn);

    const picker = document.createElement('div');
    picker.className = 'difficulty-picker';
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'difficulty-toggle';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.disabled = locked;
    const options = document.createElement('div');
    options.className = 'difficulty-options';
    options.hidden = true;
    const labelFor = (d: number) => `Difficulty ${d} (×${difficultySettings(d).goldMultiplier.toFixed(1)} gold)${d <= cleared ? ' ✓' : ''}`;
    const update = () => {
      const d = chosenDifficulty();
      toggle.innerHTML = skullSvg(d);
      toggle.title = `${labelFor(d)} – change difficulty`;
      toggle.setAttribute('aria-label', `${labelFor(d)}. Change difficulty`);
      for (const option of options.querySelectorAll<HTMLButtonElement>('.skull')) option.classList.toggle('selected', Number(option.dataset.difficulty) === d);
    };
    for (let d = 1; d <= MAX_DIFFICULTY; d++) {
      const skull = document.createElement('button');
      skull.type = 'button';
      skull.className = 'skull';
      skull.dataset.difficulty = String(d);
      skull.innerHTML = skullSvg(d);
      skull.disabled = d > unlocked;
      skull.classList.toggle('cleared', d <= cleared);
      skull.title = labelFor(d);
      skull.setAttribute('aria-label', labelFor(d));
      skull.addEventListener('click', () => {
        selectedDifficulty.set(id, d);
        options.hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        update();
      });
      options.append(skull);
    }
    toggle.addEventListener('click', () => {
      options.hidden = !options.hidden;
      toggle.setAttribute('aria-expanded', String(!options.hidden));
    });
    update();
    picker.append(toggle, options);
    row.append(picker);
    items.append(row);
  });
}
