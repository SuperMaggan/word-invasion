import type { AbilityStatus } from '../core/abilities';
import { SPELL_COLORS, SPELL_ICONS, isSpell } from '../core/buffs';
import type { PickupKind } from '../core/battle';

const ICONS: Record<string, [string, string]> = { clock: ['⏱', '#2f6fa8'], shield: ['🛡', '#3b79d8'], whirlwind: ['🌀', '#c4412c'], rampage: ['🔥', '#d9722b'], fireball: ['☄', '#e8602c'], nova: ['❄', '#6cc4ff'], missiles: ['✨', '#b66cff'], meteor: ['🌠', '#8a5a2b'], fortify: ['🛡', '#3b79d8'], bash: ['💫', '#e0b83a'], quake: ['🌋', '#8a5a2b'], bloodbath: ['🩸', '#a8142a'], rewind: ['⏪', '#2f8fa8'], haste: ['💨', '#d9922b'], stasis: ['🧊', '#5fb4e6'] };

function look(kind: PickupKind): [string, string] {
  return isSpell(kind) ? [SPELL_ICONS[kind], SPELL_COLORS[kind]] : ICONS[kind]!;
}

/** Round ability icons in the bottom-left corner; one that is on cooldown shows the seconds left. */
export function createAbilityBar(parent: HTMLElement): (abilities: readonly AbilityStatus[]) => void {
  const bar = document.createElement('div');
  bar.className = 'ability-bar';
  parent.append(bar);
  const icons = new Map<PickupKind, HTMLElement>();
  return (abilities) => {
    const kinds = abilities.map((a) => a.kind).join();
    if (kinds !== [...icons.keys()].join()) {
      icons.clear();
      bar.replaceChildren(
        ...abilities.map((a) => {
          const el = document.createElement('div');
          el.className = 'ability';
          const [icon, color] = look(a.kind);
          el.style.setProperty('--ability-color', color);
          el.innerHTML = `<span class="ability-icon">${icon}</span><span class="ability-cd"></span>`;
          icons.set(a.kind, el);
          return el;
        }),
      );
    }
    for (const a of abilities) {
      const el = icons.get(a.kind)!;
      const ready = a.remaining <= 0;
      el.classList.toggle('cooling', !ready);
      el.querySelector('.ability-cd')!.textContent = ready ? '' : String(Math.ceil(a.remaining));
    }
  };
}
