import { claimQuest, describeQuest, ensureDailyQuests, isQuestDone } from '../core/quests';
import { ENEMY_INFO } from '../core/enemies';
import type { PlayerProfile } from '../core/types';
import { repo, root } from '../app/context';
import { showBaseBehind, showIntro } from './intro';
import { drawEnemyIcon } from '../ui/worldRenderer';

export function showQuests(initial: PlayerProfile): void {
  const profile = ensureDailyQuests(initial);
  if (profile !== initial) void repo.save(profile);
  root.innerHTML = `<div class="screen"><h1>Daily quests</h1><p class="quest-note">New quests every day. They get harder and pay more as you upgrade.</p><div class="quest-list"></div><button id="back">Back</button></div>`;
  const list = root.querySelector('.quest-list')!;
  for (const quest of profile.quests?.quests ?? []) {
    const done = isQuestDone(quest);
    const row = document.createElement('div');
    row.className = `quest${done ? ' done' : ''}${quest.claimed ? ' claimed' : ''}`;
    const info = document.createElement('div');
    info.className = 'quest-info';
    const title = document.createElement('div');
    title.className = 'quest-title';
    const targetEnemy = quest.kind === 'kill-type' ? ENEMY_INFO.find((enemy) => enemy.type === quest.enemyType) : undefined;
    if (targetEnemy) {
      const icon = document.createElement('canvas');
      icon.className = 'quest-enemy-icon';
      icon.setAttribute('aria-hidden', 'true');
      drawEnemyIcon(icon, targetEnemy.type);
      icon.style.width = icon.style.height = '28px';
      const label = document.createElement('strong');
      label.textContent = `Destroy ${quest.target} ${targetEnemy.name} enemies`;
      title.append(icon, label);
    } else {
      const label = document.createElement('strong');
      label.textContent = describeQuest(quest);
      title.append(label);
    }
    const bar = document.createElement('span');
    bar.className = 'quest-bar';
    const fill = document.createElement('span');
    fill.style.width = `${Math.round((Math.min(quest.progress, quest.target) / quest.target) * 100)}%`;
    bar.append(fill);
    const count = document.createElement('small');
    count.textContent = `${Math.min(quest.progress, quest.target)} / ${quest.target}  ·  ${quest.gold} gold, ${quest.exp} exp`;
    info.append(title, bar, count);
    const claim = document.createElement('button');
    claim.type = 'button';
    claim.textContent = quest.claimed ? 'Claimed' : 'Claim';
    claim.disabled = !done || quest.claimed;
    claim.addEventListener('click', () => {
      const next = claimQuest(profile, quest.id);
      void repo.save(next).then(() => showQuests(next));
    });
    row.append(info, claim);
    list.append(row);
  }
  root.querySelector('#back')!.addEventListener('click', () => void showIntro(profile));
  showBaseBehind(profile);
}
