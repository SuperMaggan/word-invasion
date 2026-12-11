import { WORLD_ICONS } from '../core/customWorlds';

const FLAG_STYLE = 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"';
const flag = (body: string) => `<svg ${FLAG_STYLE} viewBox="0 0 60 40">${body}</svg>`;
const bands = (colors: string[], vertical: boolean) =>
  colors
    .map((c, i) => (vertical ? `<rect x="${(60 / colors.length) * i}" y="0" width="${60 / colors.length + 0.3}" height="40" fill="${c}"/>` : `<rect x="0" y="${(40 / colors.length) * i}" width="60" height="${40 / colors.length + 0.3}" fill="${c}"/>`))
    .join('');
const cross = (bg: string, fg: string, x: number, y: number, w: number) =>
  `<rect width="60" height="40" fill="${bg}"/><rect x="${x}" y="0" width="${w}" height="40" fill="${fg}"/><rect x="0" y="${y}" width="60" height="${w}" fill="${fg}"/>`;

/** Inline SVG so the icons look the same on every platform (Windows has no flag emoji). */
const ICONS: Record<string, string> = {
  english: `<svg ${FLAG_STYLE} viewBox="0 0 60 30"><clipPath id="uk-clip"><path d="M0 0h60v30H0z"/></clipPath><g clip-path="url(#uk-clip)"><path d="M0 0h60v30H0z" fill="#012169"/><path d="M0 0l60 30M60 0L0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l60 30M60 0L0 30" stroke="#C8102E" stroke-width="2.5"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></g></svg>`,
  spanish: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><path d="M0 0h60v40H0z" fill="#AA151B"/><path d="M0 10h60v20H0z" fill="#F1BF00"/></svg>`,
  onepiece: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><path d="M0 0h60v40H0z" fill="#1b1b2f"/><circle cx="30" cy="18" r="9" fill="#fff"/><rect x="24" y="24" width="12" height="6" rx="1.5" fill="#fff"/><circle cx="26.5" cy="18" r="2.4" fill="#1b1b2f"/><circle cx="33.5" cy="18" r="2.4" fill="#1b1b2f"/><path d="M12 28L48 38M48 28L12 38" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M20 9q10-8 20 0" fill="none" stroke="#e24a3a" stroke-width="3" stroke-linecap="round"/></svg>`,
    geografi: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><circle cx="30" cy="20" r="17" fill="#2f86c9"/><path d="M20 10q6-4 10 1t-2 7-8 2-3-6zM32 22q6-2 9 3t-4 9-6-4z" fill="#5fae4e"/><ellipse cx="30" cy="20" rx="7" ry="17" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/><path d="M13 20h34" stroke="#fff" stroke-opacity=".6" stroke-width="1.2"/><circle cx="30" cy="20" r="17" fill="none" stroke="#1b4f7a" stroke-width="2"/></svg>`,
  historia: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><rect width="60" height="40" fill="#6b4a2b"/><path d="M8 34V14l6-4 6 4v20zM22 34V8l8-5 8 5v26zM40 34V16l6-4 6 4v18z" fill="#e8d3a2"/><rect x="26" y="22" width="8" height="12" fill="#6b4a2b"/></svg>`,
  natur: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><rect width="60" height="40" fill="#bfe6f2"/><path d="M0 40V30q14-12 28-2t32-6v18z" fill="#4f9d4a"/><rect x="28" y="16" width="4" height="14" fill="#7a4b24"/><circle cx="30" cy="12" r="9" fill="#2f7d32"/><circle cx="50" cy="8" r="4" fill="#ffd34d"/></svg>`,
  'star-wars': `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><rect width="60" height="40" fill="#111827"/><circle cx="8" cy="8" r="1.5" fill="#fff"/><circle cx="50" cy="7" r="1" fill="#fff"/><circle cx="45" cy="30" r="1.5" fill="#fff"/><circle cx="15" cy="28" r="1" fill="#fff"/><path d="M30 7l12 26H18z" fill="#f3cf53"/><circle cx="30" cy="23" r="5" fill="#1e3a8a"/></svg>`,
  disney: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><rect width="60" height="40" fill="#244a8f"/><path d="M9 35V20l7-6 7 6v15M23 35V14l7-8 7 8v21M37 35V20l7-6 7 6v15" fill="#fff"/><path d="M27 35V23h7v12M30 6V2" stroke="#fff" stroke-width="2"/></svg>`,
  'fun-facts': `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><rect width="60" height="40" fill="#26314f"/><path d="M30 6a12 12 0 0 0-7 22v5h14v-5A12 12 0 0 0 30 6z" fill="#ffd34d"/><path d="M25 37h10" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M30 1v3M12 14l4 2M48 14l-4 2" stroke="#fff" stroke-width="2"/></svg>`,
};

const US_STRIPES = Array.from({ length: 7 }, (_, i) => `<rect x="0" y="${(40 / 7) * i}" width="60" height="${40 / 7 + 0.2}" fill="${i % 2 ? '#fff' : '#B22234'}"/>`).join('');
const GREEK_STRIPES = [1, 3, 5, 7].map((i) => `<rect x="0" y="${(40 / 9) * i}" width="60" height="${40 / 9 + 0.2}" fill="#fff"/>`).join('');

/** Flags a creator can pick for a world, keyed by the `flag-xx` icon id. */
const FLAGS: Record<string, string> = {
  'flag-gb': ICONS.english!,
  'flag-es': ICONS.spanish!,
  'flag-se': flag(cross('#006AA7', '#FECC00', 18, 16, 8)),
  'flag-no': flag(cross('#BA0C2F', '#fff', 16, 14, 12) + '<rect x="19" y="0" width="6" height="40" fill="#00205B"/><rect x="0" y="17" width="60" height="6" fill="#00205B"/>'),
  'flag-dk': flag(cross('#C8102E', '#fff', 18, 17, 6)),
  'flag-fi': flag(cross('#fff', '#003580', 16, 15, 10)),
  'flag-de': flag(bands(['#000', '#DD0000', '#FFCE00'], false)),
  'flag-fr': flag(bands(['#0055A4', '#fff', '#EF4135'], true)),
  'flag-it': flag(bands(['#009246', '#fff', '#CE2B37'], true)),
  'flag-ie': flag(bands(['#169B62', '#fff', '#FF883E'], true)),
  'flag-nl': flag(bands(['#AE1C28', '#fff', '#21468B'], false)),
  'flag-be': flag(bands(['#000', '#FAE042', '#ED2939'], true)),
  'flag-at': flag(bands(['#ED2939', '#fff', '#ED2939'], false)),
  'flag-pl': flag(bands(['#fff', '#DC143C'], false)),
  'flag-ua': flag(bands(['#0057B7', '#FFD700'], false)),
  'flag-ch': flag('<rect width="60" height="40" fill="#DA291C"/><rect x="26" y="8" width="8" height="24" fill="#fff"/><rect x="16" y="16" width="28" height="8" fill="#fff"/>'),
  'flag-jp': flag('<rect width="60" height="40" fill="#fff"/><circle cx="30" cy="20" r="12" fill="#BC002D"/>'),
  'flag-cn': flag('<rect width="60" height="40" fill="#DE2910"/><text x="6" y="19" font-size="16" fill="#FFDE00">★</text>'),
  'flag-in': flag(bands(['#FF9933', '#fff', '#138808'], false) + '<circle cx="30" cy="20" r="5" fill="none" stroke="#000080" stroke-width="1.5"/>'),
  'flag-br': flag('<rect width="60" height="40" fill="#009C3B"/><path d="M30 4L56 20L30 36L4 20z" fill="#FFDF00"/><circle cx="30" cy="20" r="8" fill="#002776"/>'),
  'flag-mx': flag(bands(['#006847', '#fff', '#CE1126'], true) + '<circle cx="30" cy="20" r="4" fill="#8C6A3F"/>'),
  'flag-ca': flag('<rect width="60" height="40" fill="#fff"/><rect width="15" height="40" fill="#D52B1E"/><rect x="45" width="15" height="40" fill="#D52B1E"/><path d="M30 8l3 7 5-2-2 8 4-1-9 8v5h-2v-5l-9-8 4 1-2-8 5 2z" fill="#D52B1E"/>'),
  'flag-us': flag(US_STRIPES + '<rect width="26" height="21.5" fill="#3C3B6E"/>'),
  'flag-gr': flag(`<rect width="60" height="40" fill="#0D5EAF"/>${GREEK_STRIPES}<rect width="22.2" height="22.2" fill="#0D5EAF"/><rect x="9.1" width="4" height="22.2" fill="#fff"/><rect y="9.1" width="22.2" height="4" fill="#fff"/>`),
  'flag-tr': flag('<rect width="60" height="40" fill="#E30A17"/><circle cx="24" cy="20" r="10" fill="#fff"/><circle cx="27" cy="20" r="8" fill="#E30A17"/><circle cx="37" cy="20" r="3" fill="#fff"/>'),
};

/** Markup for a world icon id: a flag (`flag-xx`) or an emoji. Unknown ids fall back to a globe. */
export function iconHtml(icon: string): string {
  if (!WORLD_ICONS.includes(icon)) return FALLBACK;
  return FLAGS[icon] ?? `<span aria-hidden="true">${icon}</span>`;
}

const FALLBACK = '<span aria-hidden="true">🌍</span>';
const customIcons = new Map<string, string>();

/** Remembers the icon of a player-made world so `worldIconHtml` can show it. Only icons from the allowed list are used. */
export function registerWorldIcon(worldId: string, icon: string): void {
  if (WORLD_ICONS.includes(icon)) customIcons.set(worldId, icon);
}

export function worldIconHtml(worldId: string): string {
  const icon = customIcons.get(worldId);
  return ICONS[worldId] ?? (icon ? iconHtml(icon) : FALLBACK);
}
