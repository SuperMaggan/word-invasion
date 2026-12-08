const FLAG_STYLE = 'width="100%" height="100%" preserveAspectRatio="xMidYMid meet"';

/** Inline SVG so the icons look the same on every platform (Windows has no flag emoji). */
const ICONS: Record<string, string> = {
  english: `<svg ${FLAG_STYLE} viewBox="0 0 60 30"><clipPath id="uk-clip"><path d="M0 0h60v30H0z"/></clipPath><g clip-path="url(#uk-clip)"><path d="M0 0h60v30H0z" fill="#012169"/><path d="M0 0l60 30M60 0L0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l60 30M60 0L0 30" stroke="#C8102E" stroke-width="2.5"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></g></svg>`,
  spanish: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><path d="M0 0h60v40H0z" fill="#AA151B"/><path d="M0 10h60v20H0z" fill="#F1BF00"/></svg>`,
  onepiece: `<svg ${FLAG_STYLE} viewBox="0 0 60 40"><path d="M0 0h60v40H0z" fill="#1b1b2f"/><circle cx="30" cy="18" r="9" fill="#fff"/><rect x="24" y="24" width="12" height="6" rx="1.5" fill="#fff"/><circle cx="26.5" cy="18" r="2.4" fill="#1b1b2f"/><circle cx="33.5" cy="18" r="2.4" fill="#1b1b2f"/><path d="M12 28L48 38M48 28L12 38" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M20 9q10-8 20 0" fill="none" stroke="#e24a3a" stroke-width="3" stroke-linecap="round"/></svg>`,
};

const FALLBACK = '<span aria-hidden="true">🌍</span>';

export function worldIconHtml(worldId: string): string {
  return ICONS[worldId] ?? FALLBACK;
}
