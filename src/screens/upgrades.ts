import type { PlayerProfile } from '../core/types';
import { ARTIFACTS, artifactSource, MAX_ACTIVE_ARTIFACTS, toggleArtifact, buyUpgrade, chooseClass, unlearnClass, CLASS_COST, CLASSES, interestRate, classOwning, nextUpgradeCost, UPGRADE_SECTIONS, UPGRADES, upgradeLevel, upgradePercent } from '../core/upgrades';
import { drawUpgradeIcon } from '../ui/worldRenderer';
import { repo, root } from '../app/context';
import { showIntro } from './intro';

export function showUpgrade(profile: PlayerProfile, onBack?: () => void, tab = UPGRADE_SECTIONS[0]!.id): void {
  // Buying re-renders the screen; stay where the player was scrolled on the same tab.
  const previous = root.querySelector<HTMLElement>('.screen[data-upgrade-tab]');
  const keepScroll = previous?.dataset.upgradeTab === tab ? previous.scrollTop : 0;
  root.innerHTML = `<div class="screen" data-upgrade-tab="${tab}"><div class="upgrade-head"><h1>Upgrade</h1><div class="upgrade-stats"><span class="gold"><span class="coin"></span>${profile.gold}</span><span class="upgrade-percent">${upgradePercent(profile)}% upgraded</span></div><div class="tabs"></div></div><div id="sections" class="sections"></div><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => (onBack ? onBack() : void showIntro(profile)));
  const tabs = root.querySelector('.tabs')!;
  for (const section of UPGRADE_SECTIONS) {
    const btn = document.createElement('button');
    btn.textContent = section.name;
    btn.className = `tab${section.id === tab ? ' selected' : ''}`;
    btn.addEventListener('click', () => showUpgrade(profile, onBack, section.id));
    tabs.append(btn);
  }
  const sections = root.querySelector('#sections')!;
  const section = UPGRADE_SECTIONS.find((s) => s.id === tab)!;

  const box = document.createElement('div');
  box.className = 'upgrade-section';
  if (section.id === 'artifacts') {
    sections.append(artifactPanel(profile, onBack));
    root.querySelector<HTMLElement>('.screen')!.scrollTop = keepScroll;
    return;
  }
  if (section.id === 'classes') box.append(...classCards(profile, onBack));
  for (const def of UPGRADES.filter((u) => u.sectionId === section.id)) {
    // A class upgrade is only offered to the class it belongs to.
    const owner = classOwning(def.id);
    if (owner && profile.playerClass !== owner.id) continue;
    const level = upgradeLevel(profile, def.id);
    const cost = nextUpgradeCost(def, level);
    const row = document.createElement('div');
    row.className = `upgrade${cost === null ? ' maxed' : profile.gold >= cost ? ' affordable' : ''}`;
    const pills = Array.from({ length: def.maxLevel }, (_, i) => `<span class="pill${i < level ? ' on' : ''}"></span>`).join('');
    row.innerHTML = `<canvas class="icon"></canvas><div class="info"><h3>${def.name} <small>(${level}/${def.maxLevel})</small></h3><p class="desc">${def.description}</p><div class="buyrow"><button class="buy"></button><div class="pills">${pills}</div></div></div>`;
    drawUpgradeIcon(row.querySelector('canvas')!, def.id, level);
    const buy = row.querySelector<HTMLButtonElement>('.buy')!;
    if (cost === null) buy.textContent = 'MAX';
    else buy.innerHTML = `<span class="coin"></span>${cost}`;
    buy.disabled = cost === null || profile.gold < cost;
    if (cost !== null && profile.gold < cost) buy.title = `${cost - profile.gold} more gold needed`;
    buy.addEventListener('click', () => {
      const next = buyUpgrade(profile, def);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, tab);
    });
    box.append(row);
  }
  if (section.id === 'base') {
    const note = document.createElement('p');
    note.className = 'desc';
    const bank = upgradeLevel(profile, 'bank');
    note.textContent = bank > 0 ? `Bank bonus: ${Math.round(interestRate(bank) * 100)}% of the gold you win in a round, paid when you win it.` : '';
    if (note.textContent) box.append(note);
  }
  sections.append(box);
  root.querySelector<HTMLElement>('.screen')!.scrollTop = keepScroll;
}

/** Dense artifact collection: tap an owned tile to equip/unequip it. Artifacts only come from boss drops. */
export function artifactPanel(profile: PlayerProfile, onBack?: () => void): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'artifacts';
  const owned = profile.artifacts ?? [];
  const active = profile.activeArtifacts ?? [];
  const slots = Array.from({ length: MAX_ACTIVE_ARTIFACTS }, (_, i) => {
    const def = ARTIFACTS.find((a) => a.id === active[i]);
    return `<span class="slot${def ? ' filled' : ''}    ${def?.epic ? ' epic' : ''}${def?.common ? ' common' : ''}">${def ? def.icon : ''}</span>`;
  }).join('');
  const found = ARTIFACTS.filter((a) => owned.includes(a.id)).length;
  panel.innerHTML = `<div class="artifact-slots"><span>Active ${active.length}/${MAX_ACTIVE_ARTIFACTS}</span>${slots}<span class="artifact-found">Found ${found}/${ARTIFACTS.length}</span></div><div class="artifact-grid"></div><p class="desc artifact-detail">Tap an owned artifact to equip it, or point at a "?" to see how it drops.</p><p class="desc artifact-rates">Drop chances per kill: ${[ARTIFACTS.find((a) => !a.epic && !a.common), ARTIFACTS.find((a) => a.epic), ARTIFACTS.find((a) => a.common)].map((a) => (a ? artifactSource(a) : '')).join(' ')}</p>`;
  const grid = panel.querySelector('.artifact-grid')!;
  const detail = panel.querySelector<HTMLElement>('.artifact-detail')!;
  for (const def of ARTIFACTS) {
    const isOwned = owned.includes(def.id);
    const isActive = active.includes(def.id);
    const tile = document.createElement('button');
    tile.className = `artifact${isOwned ? ' owned' : ''}${isActive ? ' active' : ''}${def.epic ? ' epic' : ''}${def.common ? ' common' : ''}`;
    tile.innerHTML = isOwned ? `<span class="a-icon">${def.icon}</span><span class="a-name">${def.name}</span>` : `<span class="a-icon">?</span><span class="a-name">Not found</span>`;
    const text = isOwned ? `${def.name}: ${def.description}${isActive ? ' (equipped)' : ''}` : `Not found yet. ${artifactSource(def)}`;
    tile.title = text;
    tile.disabled = !isOwned || (!isActive && active.length >= MAX_ACTIVE_ARTIFACTS);
    tile.addEventListener('mouseenter', () => (detail.textContent = text));
    tile.addEventListener('focus', () => (detail.textContent = text));
    tile.addEventListener('click', () => {
      const next = toggleArtifact(profile, def.id);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, 'artifacts');
    });
    grid.append(tile);
  }
  return panel;
}

/** One card per class; a class is bought once, can be unlearned for free, and relearned for free. */
export function classCards(profile: PlayerProfile, onBack?: () => void): HTMLElement[] {
  return CLASSES.map((cls) => {
    const card = document.createElement('div');
    card.className = `upgrade class${profile.playerClass === cls.id ? ' chosen' : ''}`;
    card.innerHTML = `<div class="class-icon"></div><div class="info"><h3></h3><p class="desc"></p><div class="buyrow"><button class="buy"></button></div></div>`;
    card.querySelector('.class-icon')!.textContent = cls.icon;
    card.querySelector('h3')!.textContent = cls.name;
    card.querySelector('.desc')!.textContent = cls.description;
    const buy = card.querySelector<HTMLButtonElement>('.buy')!;
    if (profile.playerClass === cls.id) buy.textContent = 'Unlearn · free';
    else buy.textContent = `Choose · ${CLASS_COST} gold`;
    buy.disabled = profile.playerClass === cls.id ? false : profile.playerClass !== undefined || profile.gold < CLASS_COST;
    buy.addEventListener('click', () => {
      const next = profile.playerClass === cls.id ? unlearnClass(profile) : chooseClass(profile, cls.id);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, 'classes');
    });
    return card;
  });
}
