const INK = '#2b2116';

const mix = (a: number, b: number, t: number): number => Math.round(a + (b - a) * t);

/**
 * A skull for a difficulty (1-10) that grows more menacing: angry brows, cracks, glowing eyes,
 * horns, fangs and finally flames around a blood-red skull.
 */
export function skullSvg(level: number): string {
  const d = Math.max(1, Math.min(10, Math.round(level)));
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

  return `<svg viewBox="-1 -2 34 34" width="100%" height="100%" aria-hidden="true">${parts.join('')}</svg>`;
}
