const INK = '#2b2116';

const mix = (a: number, b: number, t: number): number => Math.round(a + (b - a) * t);

/** Opens a group that shrinks the skull so the number behind it stays readable. */
const SMALLER = '<g transform="translate(3 3) scale(0.82)">';

/** The difficulty number, drawn big behind the skull. */
function backdrop(d: number, color: string): string {
  const wide = d >= 10;
  return `<text x="16" y="30" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="38" textLength="${wide ? 33 : 22}" lengthAdjust="spacingAndGlyphs" fill="${color}" stroke="${INK}" stroke-width="1.2" paint-order="stroke">${d}</text>`;
}

interface Theme {
  bone: string;
  eye: string;
  aura: string;
  hot: string;
}

const ELITE_THEMES: Theme[] = [
  { bone: '#cfeeff', eye: '#4fd8ff', aura: '#39a9ff', hot: '#d9f6ff' }, // 11-12 frost
  { bone: '#b8e07a', eye: '#d6ff2a', aura: '#4fbf2a', hot: '#eaff8a' }, // 13-14 toxic
  { bone: '#c9a6f0', eye: '#ff4fe8', aura: '#8a3cff', hot: '#f0c2ff' }, // 15-16 void
  { bone: '#ffe9a6', eye: '#fff25a', aura: '#ffb81f', hot: '#fffbd0' }, // 17-18 storm gold
  { bone: '#2c2a38', eye: '#ffffff', aura: '#ff2a2a', hot: '#ffd23c' }, // 19-20 obsidian
];

/** Difficulties 11-20: a horned, flaming skull in a new colour theme per pair, gaining a trinket each step. */
function eliteSkull(d: number): string {
  const tier = Math.floor((d - 11) / 2);
  const hi = d % 2 === 0;
  const t = ELITE_THEMES[tier]!;
  const parts: string[] = [];

  parts.push(
    `<path d="M4 20C0 14 3 8 6 3c1 4 3 5 3 9z" fill="${t.aura}"/>`,
    `<path d="M28 20c4-6 1-12-2-17-1 4-3 5-3 9z" fill="${t.aura}"/>`,
    `<path d="M16 6C12 3 13 0 15 -1c0 3 3 3 3 7z" fill="${t.hot}"/>`,
    `<path d="M8 10C2 8 0 4 2 0c4 1 7 3 8 7z" fill="#d8c79a" stroke="${INK}" stroke-width="0.8"/>`,
    `<path d="M24 10c6-2 8-6 6-10-4 1-7 3-8 7z" fill="#d8c79a" stroke="${INK}" stroke-width="0.8"/>`,
    `<path d="M16 3C9 3 5 8 5 14c0 4 2 6 4 7v4h14v-4c2-1 4-3 4-7 0-6-4-11-11-11z" fill="${t.bone}" stroke="${INK}" stroke-width="1"/>`,
    `<rect x="10" y="24" width="12" height="6" rx="1.2" fill="${t.bone}" stroke="${INK}" stroke-width="1"/>`,
    `<path d="M13 24.5v5M16 24.5v5M19 24.5v5" stroke="${INK}" stroke-width="0.9"/>`,
    `<path d="M10.5 24.5l1.4 6 1.6-6z" fill="#fff" stroke="${INK}" stroke-width="0.7"/>`,
    `<path d="M18.5 24.5l1.6 6 1.4-6z" fill="#fff" stroke="${INK}" stroke-width="0.7"/>`,
    `<ellipse cx="11" cy="16" rx="5.5" ry="4.6" fill="${t.eye}" opacity="0.45"/>`,
    `<ellipse cx="21" cy="16" rx="5.5" ry="4.6" fill="${t.eye}" opacity="0.45"/>`,
    `<path d="M6.5 12.5L14.5 16l-1 4H8z" fill="${t.eye}" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/><path d="M25.5 12.5L17.5 16l1 4H24z" fill="${t.eye}" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`,
    `<path d="M16 19.5l-1.8 3.2h3.6z" fill="${INK}"/>`,
  );

  switch (tier) {
    case 0: // ice shards crowning the skull
      parts.push(`<path d="M11 5l1.5-6 1.5 6zM18 5l1.5-6 1.5 6z" fill="${t.hot}" stroke="${INK}" stroke-width="0.6"/>`);
      if (hi) parts.push(`<path d="M7 8l-4-4 6 1zM25 8l4-4-6 1z" fill="${t.hot}" stroke="${INK}" stroke-width="0.6"/>`);
      break;
    case 1: // toxic drips
      parts.push(`<circle cx="9" cy="28" r="1.4" fill="${t.eye}"/><circle cx="23" cy="29" r="1.2" fill="${t.eye}"/>`);
      if (hi) parts.push(`<path d="M16 30c-1.6 1.6-1.6 3 0 3.4 1.6-.4 1.6-1.8 0-3.4z" fill="${t.eye}" stroke="${INK}" stroke-width="0.5"/>`);
      break;
    case 2: // third eye
      parts.push(`<ellipse cx="16" cy="9" rx="2.6" ry="1.8" fill="#fff" stroke="${INK}" stroke-width="0.7"/><circle cx="16" cy="9" r="1" fill="${t.eye}"/>`);
      if (hi) parts.push(`<ellipse cx="16" cy="16" rx="15" ry="14" fill="none" stroke="${t.hot}" stroke-width="0.7" stroke-dasharray="2 2"/>`);
      break;
    case 3: // lightning bolts, and a crown for the strongest
      parts.push(`<path d="M3 14l3-3-1 3h3l-4 5 1-4z" fill="${t.eye}" stroke="${INK}" stroke-width="0.5"/><path d="M29 14l-3-3 1 3h-3l4 5-1-4z" fill="${t.eye}" stroke="${INK}" stroke-width="0.5"/>`);
      if (hi) parts.push(`<path d="M9 5l2-4 2.5 3L16 0l2.5 4 2.5-3 2 4z" fill="#ffd23c" stroke="${INK}" stroke-width="0.6"/>`);
      break;
    default: // halo and crown, the final skull burning gold
      parts.push(`<ellipse cx="16" cy="1" rx="9" ry="2.4" fill="none" stroke="#ffd23c" stroke-width="1.3"/>`);
      parts.push(`<path d="M9 5l2-4 2.5 3L16 0l2.5 4 2.5-3 2 4z" fill="#ffd23c" stroke="${INK}" stroke-width="0.6"/>`);
      if (hi) parts.push(`<circle cx="16" cy="3" r="1.1" fill="#ff2a2a"/><circle cx="11" cy="16" r="1.6" fill="#ffd23c"/><circle cx="21" cy="16" r="1.6" fill="#ffd23c"/>`);
  }

  return `<svg viewBox="-1 -3 34 37" width="100%" height="100%" aria-hidden="true">${backdrop(d, t.aura)}${SMALLER}${parts.join('')}</g></svg>`;
}

/**
 * A skull for a difficulty (1-20) that grows more menacing: angry brows, cracks, glowing eyes,
 * horns, fangs and flames around a blood-red skull at 10, then themed elite skulls up to 20.
 * The difficulty number is written faintly in the background.
 */
export function skullSvg(level: number): string {
  const d = Math.max(1, Math.min(20, Math.round(level)));
  if (d > 10) return eliteSkull(d);
  const red = Math.max(0, (d - 5) / 5);
  const bone = `rgb(${mix(236, 150, red)},${mix(230, 40, red)},${mix(210, 35, red)})`;
  const eye = d >= 7 ? '#ff2a2a' : d >= 5 ? '#ff9d00' : INK;
  const angry = d >= 3;
  const parts: string[] = [];

  if (d >= 9) {
    const big = d === 10;
    parts.push(
      `<path d="M4 20C0 14 3 8 6 3c1 4 3 5 3 9z" fill="#ff7a1a"/>`,
      `<path d="M28 20c4-6 1-12-2-17-1 4-3 5-3 9z" fill="#ff7a1a"/>`,
      `<path d="M16 6C12 3 13 0 15 -1c0 3 3 3 3 7z" fill="${big ? '#ffd23c' : '#ff7a1a'}"/>`,
    );
  }
  if (d >= 6) {
    const horn = d >= 8 ? 'M8 10C2 8 0 4 2 0c4 1 7 3 8 7z' : 'M8 9C4 8 3 5 4 3c3 0 5 2 6 4z';
    const mirror = d >= 8 ? 'M24 10c6-2 8-6 6-10-4 1-7 3-8 7z' : 'M24 9c4-1 5-4 4-6-3 0-5 2-6 4z';
    parts.push(`<path d="${horn}" fill="#d8c79a" stroke="${INK}" stroke-width="0.8"/>`, `<path d="${mirror}" fill="#d8c79a" stroke="${INK}" stroke-width="0.8"/>`);
  }

  parts.push(
    `<path d="M16 3C9 3 5 8 5 14c0 4 2 6 4 7v4h14v-4c2-1 4-3 4-7 0-6-4-11-11-11z" fill="${bone}" stroke="${INK}" stroke-width="1"/>`,
    `<rect x="10" y="24" width="12" height="6" rx="1.2" fill="${bone}" stroke="${INK}" stroke-width="1"/>`,
    `<path d="M13 24.5v5M16 24.5v5M19 24.5v5" stroke="${INK}" stroke-width="0.9"/>`,
  );

  if (d >= 7) {
    parts.push(
      `<path d="M10.5 24.5l1.4 6 1.6-6z" fill="#fff" stroke="${INK}" stroke-width="0.7"/>`,
      `<path d="M18.5 24.5l1.6 6 1.4-6z" fill="#fff" stroke="${INK}" stroke-width="0.7"/>`,
    );
  }
  if (d >= 4) parts.push(`<path d="M21 3.5l-2 5 3 3-2.5 4" fill="none" stroke="${INK}" stroke-width="0.9" stroke-linejoin="round"/>`);
  if (d >= 8) parts.push(`<path d="M9 6l3 3M23 6l-3 3" stroke="${INK}" stroke-width="0.9" stroke-linecap="round"/>`);

  if (d >= 5) parts.push(`<ellipse cx="11" cy="16" rx="5" ry="4.2" fill="${eye}" opacity="0.35"/>`, `<ellipse cx="21" cy="16" rx="5" ry="4.2" fill="${eye}" opacity="0.35"/>`);
  parts.push(
    angry
      ? `<path d="M6.5 12.5L14.5 16l-1 4H8z" fill="${eye}" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/><path d="M25.5 12.5L17.5 16l1 4H24z" fill="${eye}" stroke="${INK}" stroke-width="0.8" stroke-linejoin="round"/>`
      : `<circle cx="11.5" cy="16" r="3.2" fill="${eye}"/><circle cx="20.5" cy="16" r="3.2" fill="${eye}"/>`,
  );
  parts.push(`<path d="M16 19.5l-1.8 3.2h3.6z" fill="${INK}"/>`);

  return `<svg viewBox="-1 -2 34 34" width="100%" height="100%" aria-hidden="true">${backdrop(d, '#e0b63a')}${SMALLER}${parts.join('')}</g></svg>`;
}
