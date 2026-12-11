import type { PlayerProfile } from '../core/types';
import { characterTitle, CLASS_UNLOCK_LEVEL, playerLevel } from '../core/experience';
import { ARTIFACTS, type ClassDef, type UpgradeDef, artifactSource, artifactTier, classPointsAvailable, TIER_UNLOCK_POINTS, tierUnlocked, MAX_ACTIVE_ARTIFACTS, toggleArtifact, buyUpgrade, chooseClass, unlearnClass, CLASS_COST, UNLEARN_COST, CLASSES, equippedArtifacts, interestRate, classOwning, nextUpgradeCost, upgradeCooldown, UPGRADE_SECTIONS, UPGRADES, upgradeLevel, upgradePercent } from '../core/upgrades';
import { drawUpgradeIcon } from '../ui/worldRenderer';
import { devMode, repo, root } from '../app/context';
import { showIntro } from './intro';

const BASE_GROUPS: { name: string; ids: string[] }[] = [
  { name: 'Economy', ids: ['factory', 'bank', 'refinery'] },
  { name: 'Defense', ids: ['laser', 'wall', 'houses', 'lives'] },
];
const collapsedGroups = new Set<string>();

const BASE_EFFECTS: Record<string, (level: number) => string> = {
  factory: (l) => `${l} gold / 5 s`,
  laser: (l) => `${1 + l} damage`,
  bank: (l) => `${Math.round(interestRate(l) * 100)}% bonus`,
  houses: (l) => `${Math.round((l / 12) * 100)}% of the word shown`,
  refinery: (l) => `+${l * 0.75} gold / enemy`,
  wall: (l) => `-${l} damage taken`,
  lives: (l) => `+${l} lives`,
  'harvester-count': (l) => `${l} ${l === 1 ? 'harvester' : 'harvesters'}`,
  'harvester-gold': (l) => `${1 + l} gold / spice`,
  'harvester-life': (l) => `${1 + l} ${l === 0 ? 'life' : 'lives'}`,
  'harvester-capacity': (l) => `${10 + 2 * l} spice`,
  'harvester-heal': (l) => `${l} ${l === 1 ? 'life' : 'lives'} / 5 spice`,
  'harvester-turret-damage': (l) => (l === 0 ? 'no turret' : `${l} damage`),
  'harvester-turret-speed': (l) => `1 shot / ${(5 - 0.45 * l).toFixed(2).replace(/\.?0+$/, '')} s`,
  'harvester-turret-radius': (l) => `${100 + 15 * l} range`,
};

function effectLine(id: string, level: number, maxLevel: number): string {
  const effect = BASE_EFFECTS[id];
  if (!effect) return '';
  return level >= maxLevel ? effect(level) : `${effect(level)} → ${effect(level + 1)}`;
}

export function showUpgrade(profile: PlayerProfile, onBack?: () => void, tab = UPGRADE_SECTIONS[0]!.id): void {
  // Buying re-renders the screen; stay where the player was scrolled on the same tab.
  const previous = root.querySelector<HTMLElement>('.screen[data-upgrade-tab]');
  const keepScroll = previous?.dataset.upgradeTab === tab ? previous.scrollTop : 0;
  const isCharacter = tab === 'classes' || tab.startsWith('class:');
  const classTab = isCharacter ? (CLASSES.find((c) => `class:${c.id}` === tab) ?? CLASSES.find((c) => c.id === profile.playerClass) ?? CLASSES[0]!) : undefined;
  if (classTab) tab = `class:${classTab.id}`;
  root.innerHTML = `<div class="screen" data-upgrade-tab="${tab}"><div class="upgrade-head"><h1>${isCharacter ? `${characterTitle(profile)}` : 'Upgrade'}</h1><div class="upgrade-stats">${isCharacter ? '' : `<span class="gold"><span class="coin"></span>${profile.gold}</span>`}${isCharacter ? '' : `<span class="upgrade-percent">${upgradePercent(profile)}% upgraded</span>`}</div>${isCharacter && !profile.playerClass && playerLevel(profile) >= CLASS_UNLOCK_LEVEL ? '<p class="choose-class">Choose class</p>' : ''}<div class="tabs"></div></div><div id="sections" class="sections"></div><button id="back">Back</button></div>`;
  root.querySelector('#back')!.addEventListener('click', () => (onBack ? onBack() : void showIntro(profile)));
  const tabs = root.querySelector('.tabs')!;
  if (classTab) {
    for (const cls of CLASSES) {
      const btn = document.createElement('button');
      btn.textContent = `${cls.icon} ${cls.name}`;
      if (cls.id === profile.playerClass) {
        const pts = document.createElement('span');
        pts.className = 'class-points';
        pts.title = 'Class points available';
        pts.textContent = String(classPointsAvailable(profile));
        btn.append(pts);
      }
      btn.className = `tab${cls.id === classTab.id ? ' selected' : ''}`;
      btn.addEventListener('click', () => showUpgrade(profile, onBack, `class:${cls.id}`));
      tabs.append(btn);
    }
  }
  for (const section of isCharacter ? [] : UPGRADE_SECTIONS.filter((s) => s.id !== 'classes')) {
    const btn = document.createElement('button');
    btn.textContent = section.name;
    btn.className = `tab${section.id === tab ? ' selected' : ''}`;
    btn.addEventListener('click', () => showUpgrade(profile, onBack, section.id));
    tabs.append(btn);
  }
  const sections = root.querySelector('#sections')!;
  const section = classTab ? UPGRADE_SECTIONS.find((s) => s.id === 'classes')! : UPGRADE_SECTIONS.find((s) => s.id === tab)!;

  const box = document.createElement('div');
  box.className = 'upgrade-section';
  if (section.id === 'artifacts') {
    sections.append(artifactPanel(profile, onBack));
    root.querySelector<HTMLElement>('.screen')!.scrollTop = keepScroll;
    return;
  }
  const branches = document.createElement('div');
  branches.className = 'tree-branches';
  const tierBranches = new Map<number, HTMLElement>();
  const branchesFor = (def: UpgradeDef): HTMLElement => {
    const tier = def.tier ?? 1;
    let tierBox = tierBranches.get(tier);
    if (!tierBox) {
      const label = document.createElement('p');
      const open = tierUnlocked(profile, def);
      label.className = `tier-label${open ? '' : ' locked'}`;
      label.textContent = open ? `Tier ${tier}` : `Tier ${tier} · needs ${TIER_UNLOCK_POINTS} points in tier ${tier - 1}`;
      tierBox = document.createElement('div');
      tierBox.className = 'tree-branches';
      box.append(label, tierBox);
      tierBranches.set(tier, tierBox);
    }
    return tierBox;
  };
  if (classTab) {
    box.classList.add('skill-tree');
    box.append(classCard(profile, classTab, onBack));
  } else box.classList.add('upgrade-list');
  const groups = new Map<string, HTMLElement>();
  const groupFor = (def: UpgradeDef): HTMLElement => {
    const group = section.id === 'base' ? BASE_GROUPS.find((g) => g.ids.includes(def.id)) : undefined;
    if (!group) return box;
    let body = groups.get(group.name);
    if (!body) {
      const details = document.createElement('details');
      details.className = 'upgrade-group';
      details.open = !collapsedGroups.has(group.name);
      details.addEventListener('toggle', () => (details.open ? collapsedGroups.delete(group.name) : collapsedGroups.add(group.name)));
      const summary = document.createElement('summary');
      summary.textContent = group.name;
      body = document.createElement('div');
      body.className = 'group-body';
      details.append(summary, body);
      box.append(details);
      groups.set(group.name, body);
    }
    return body;
  };
  for (const def of UPGRADES.filter((u) => u.sectionId === section.id).sort((a, b) => (a.tier ?? 1) - (b.tier ?? 1))) {
    // A class upgrade is only offered to the class it belongs to, and can only be bought once that class is chosen.
    const owner = classOwning(def.id);
    if (classTab ? owner?.id !== classTab.id : owner) continue;
    const level = upgradeLevel(profile, def.id);
    const cost = nextUpgradeCost(def, level);
    const locked = owner !== undefined && (profile.playerClass !== owner.id || !tierUnlocked(profile, def));
    const noPoints = owner !== undefined && classPointsAvailable(profile) < 1;
    const cooldown = upgradeCooldown(profile, def.id);
    const free = devMode(profile);
    const row = document.createElement('div');
    row.className = `upgrade${cost === null ? ' maxed' : !locked && (owner ? !noPoints : free || profile.gold >= cost) ? ' affordable' : ''}`;
    const progress = Math.max(0, Math.min(level, def.maxLevel));
    const levelMarkers = Array.from({ length: def.maxLevel }, (_, i) => `<span class="${i < progress ? 'on' : ''}${i >= 10 ? ' mastery' : ''}" title="Level ${i + 1}" aria-hidden="true"></span>`).join('');
    const effect = effectLine(def.id, level, def.maxLevel);
    row.innerHTML = `<canvas class="icon"></canvas><div class="info"><h3>${def.name} <small class="lvl${level > 10 ? ' mastery' : ''}">${level}/${def.maxLevel}</small></h3><p class="desc">${def.description}</p>${effect ? `<p class="effect">${effect}</p>` : ''}${cooldown === null ? '' : `<p class="desc cooldown">⏳ Cooldown: ${cooldown} s</p>`}<div class="buyrow"><div class="upgrade-progress" role="progressbar" aria-label="${def.name} level" aria-valuemin="0" aria-valuemax="${def.maxLevel}" aria-valuenow="${progress}" aria-valuetext="${progress} of ${def.maxLevel}" style="grid-template-columns:repeat(${def.maxLevel},minmax(0,1fr))">${levelMarkers}</div><button class="buy"></button></div></div>`;
    drawUpgradeIcon(row.querySelector('canvas')!, def.id, level);
    const buy = row.querySelector<HTMLButtonElement>('.buy')!;
    if (cost === null) buy.textContent = 'MAX';
    else if (owner) buy.textContent = '1 point';
    else buy.innerHTML = `<span class="coin"></span>${cost}`;
    buy.disabled = cost === null || locked || (owner ? noPoints : !free && profile.gold < cost);
    if (owner && profile.playerClass !== owner.id) buy.title = `Choose ${owner.name} to buy this`;
    else if (locked) buy.title = `Put ${TIER_UNLOCK_POINTS} points in the tier above first`;
    else if (owner && noPoints) buy.title = 'No class points left; every level up grants one';
    else if (!owner && cost !== null && !free && profile.gold < cost) buy.title = `${cost - profile.gold} more gold needed`;
    buy.addEventListener('click', () => {
      const next = buyUpgrade(profile, def, free);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, tab);
    });
    (classTab ? branchesFor(def) : groupFor(def)).append(row);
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
  const active = equippedArtifacts(profile);
  const tierNames = { common: 'Common', boss: 'Boss', epic: 'Epic', mythic: 'Mythic' };
  const tierOrder = { common: 0, boss: 1, epic: 2, mythic: 3 };
  const artifacts = [...ARTIFACTS].sort((a, b) => tierOrder[artifactTier(a)] - tierOrder[artifactTier(b)] || a.name.localeCompare(b.name));
  const focusNames = { offense: 'Offense', defense: 'Defense', economy: 'Economy', harvester: 'Harvester', control: 'Control', hybrid: 'Hybrid' };
  const slots = Array.from({ length: MAX_ACTIVE_ARTIFACTS }, (_, i) => {
    const def = ARTIFACTS.find((a) => a.id === active[i]);
    return `<span class="slot${def ? ' filled' : ''}${def ? ` ${artifactTier(def)}` : ''}"${def ? ` title="${def.name}"` : ''}>${def ? def.icon : ''}</span>`;
  }).join('');
  const found = ARTIFACTS.filter((a) => owned.includes(a.id)).length;
  panel.innerHTML = `<div class="artifact-slots"><span>Active ${active.length}/${MAX_ACTIVE_ARTIFACTS}</span>${slots}<span class="artifact-found">Found ${found}/${ARTIFACTS.length}</span></div><div class="artifact-filters"><label>Tier <select class="artifact-tier-filter" aria-label="Filter artifacts by tier"><option value="all">All tiers</option><option value="common">Common</option><option value="boss">Boss</option><option value="epic">Epic</option><option value="mythic">Mythic</option></select></label><label>Focus <select class="artifact-focus-filter" aria-label="Filter artifacts by focus"><option value="all">All focuses</option><option value="offense">Offense</option><option value="defense">Defense</option><option value="economy">Economy</option><option value="harvester">Harvester</option><option value="control">Control</option><option value="hybrid">Hybrid</option></select></label></div><div class="artifact-grid"></div><p class="desc artifact-detail">Select an artifact to view its effect, trigger, and drop source.</p><p class="desc artifact-rates">Drop chances by tier: ${['common', 'boss', 'epic', 'mythic'].map((tier) => { const def = ARTIFACTS.find((a) => artifactTier(a) === tier); return def ? artifactSource(def) : ''; }).join(' ')}</p>`;
  const grid = panel.querySelector('.artifact-grid')!;
  const detail = panel.querySelector<HTMLElement>('.artifact-detail')!;
  const tierFilter = panel.querySelector<HTMLSelectElement>('.artifact-tier-filter')!;
  const focusFilter = panel.querySelector<HTMLSelectElement>('.artifact-focus-filter')!;
  const tiles: HTMLButtonElement[] = [];
  for (const def of artifacts) {
    const isOwned = owned.includes(def.id);
    const isActive = active.includes(def.id);
    const tier = artifactTier(def);
    const tile = document.createElement('button');
    tile.className = `artifact ${tier}${isOwned ? ' owned' : ''}${isActive ? ' active' : ''}`;
    tile.innerHTML = isOwned
      ? `<span class="a-icon">${def.icon}</span><span class="a-name">${def.name}</span><span class="a-tier">${tierNames[tier]}</span>`
      : `<span class="a-icon">?</span><span class="a-name">Not found</span><span class="a-tier">${tierNames[tier]}</span>`;
    const text = isOwned ? `${def.name} — ${def.description} Focus: ${focusNames[def.focus]}.${isActive ? ' Equipped.' : ''} ${artifactSource(def)}` : `Not found yet. ${tierNames[tier]} · ${focusNames[def.focus]}. ${artifactSource(def)}`;
    tile.title = text;
    const activeMythic = active.some((id) => ARTIFACTS.some((a) => a.id === id && a.mythic));
    tile.disabled = isOwned && !isActive && (active.length >= MAX_ACTIVE_ARTIFACTS || Boolean(def.mythic && activeMythic));
    if (def.mythic && activeMythic && !isActive) tile.title = `${text} Unequip the active mythic first.`;
    else if (isOwned && !isActive && active.length >= MAX_ACTIVE_ARTIFACTS) tile.title = `${text} All artifact slots are full.`;
    tile.addEventListener('mouseenter', () => (detail.textContent = text));
    tile.addEventListener('focus', () => (detail.textContent = text));
    tile.addEventListener('click', () => {
      if (!isOwned) {
        detail.textContent = text;
        return;
      }
      const next = toggleArtifact(profile, def.id);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, 'artifacts');
    });
    grid.append(tile);
    tiles.push(tile);
  }
  const applyFilters = () => {
    for (let i = 0; i < tiles.length; i++) {
      const def = artifacts[i]!;
      tiles[i]!.hidden = (tierFilter.value !== 'all' && tierFilter.value !== artifactTier(def)) || (focusFilter.value !== 'all' && focusFilter.value !== def.focus);
    }
  };
  tierFilter.addEventListener('change', applyFilters);
  focusFilter.addEventListener('change', applyFilters);
  const initialDetail = ARTIFACTS.find((a) => active.includes(a.id)) ?? ARTIFACTS.find((a) => owned.includes(a.id));
  if (initialDetail) detail.textContent = `${initialDetail.name} — ${initialDetail.description} Focus: ${focusNames[initialDetail.focus]}.${active.includes(initialDetail.id) ? ' Equipped.' : ''} ${artifactSource(initialDetail)}`;
  return panel;
}

/** The card for one class; a class is bought once, can be unlearned for a fee, and relearned for the usual cost. */
export function classCard(profile: PlayerProfile, cls: ClassDef, onBack?: () => void): HTMLElement {
  {
    const card = document.createElement('div');
    card.className = `upgrade class${profile.playerClass === cls.id ? ' chosen' : ''}`;
    card.innerHTML = `<div class="class-icon"></div><div class="info"><h3></h3><p class="desc"></p><div class="buyrow"><button class="buy"></button></div></div>`;
    card.querySelector('.class-icon')!.textContent = cls.icon;
    card.querySelector('h3')!.textContent = cls.name;
    card.querySelector('.desc')!.textContent = cls.description;
    const free = devMode(profile);
    const buy = card.querySelector<HTMLButtonElement>('.buy')!;
    if (profile.playerClass === cls.id) buy.textContent = free ? 'Unlearn · free' : `Unlearn · ${UNLEARN_COST} gold`;
    else if (playerLevel(profile) < CLASS_UNLOCK_LEVEL) buy.textContent = `Reach level ${CLASS_UNLOCK_LEVEL}`;
    else buy.textContent = free ? 'Choose · free' : `Choose · ${CLASS_COST} gold`;
    buy.disabled = profile.playerClass === cls.id ? !free && profile.gold < UNLEARN_COST : profile.playerClass !== undefined || (!free && profile.gold < CLASS_COST) || playerLevel(profile) < CLASS_UNLOCK_LEVEL;
    buy.addEventListener('click', () => {
      const next = profile.playerClass === cls.id ? unlearnClass(profile, free) : chooseClass(profile, cls.id, free);
      if (!next) return;
      void repo.save(next);
      showUpgrade(next, onBack, `class:${cls.id}`);
    });
    return card;
  }
}
