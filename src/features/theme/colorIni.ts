// Parses a Spicetify color.ini and produces CSS variables for the web player.

export type Scheme = Record<string, string>; // key -> "rrggbb"

export function parseColorIni(text: string): Map<string, Scheme> {
  const schemes = new Map<string, Scheme>();
  let current: Scheme | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/[;#].*$/, '').trim();
    if (!line) continue;
    const sec = line.match(/^\[(.+)\]$/);
    if (sec) {
      current = {};
      schemes.set(sec[1].trim(), current);
      continue;
    }
    const kv = line.match(/^([\w-]+)\s*=\s*([0-9a-fA-F]{3}|[0-9a-fA-F]{6})\b/);
    if (kv && current) {
      let hex = kv[2].toLowerCase();
      if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
      current[kv[1].toLowerCase()] = hex;
    }
  }
  return schemes;
}

function rgb(hex: string) {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');
}

// Spotify "encore" design-token variables -> Spicetify color keys, in order of preference.
const ENCORE_MAP: Record<string, string[]> = {
  '--background-base': ['main'],
  '--background-highlight': ['highlight', 'main-elevated'],
  '--background-press': ['highlight-elevated', 'highlight'],
  '--background-elevated-base': ['main-elevated', 'card'],
  '--background-elevated-highlight': ['highlight-elevated', 'highlight'],
  '--background-elevated-press': ['highlight-elevated'],
  '--background-tinted-base': ['card', 'main-elevated'],
  '--background-tinted-highlight': ['highlight-elevated', 'highlight'],
  '--text-base': ['text'],
  '--text-subdued': ['subtext'],
  '--text-bright-accent': ['button', 'button-active'],
  '--essential-base': ['text'],
  '--essential-subdued': ['subtext', 'button-disabled'],
  '--essential-bright-accent': ['button', 'button-active'],
  '--decorative-base': ['text'],
  '--decorative-subdued': ['highlight', 'main-elevated'],
};

export function schemeToCss(scheme: Scheme): string {
  const vars: string[] = [];
  for (const [k, hex] of Object.entries(scheme)) {
    vars.push(`--spice-${k}: #${hex};`, `--spice-rgb-${k}: ${rgb(hex)};`);
  }
  const encore: string[] = [];
  for (const [cssVar, keys] of Object.entries(ENCORE_MAP)) {
    const key = keys.find((k) => scheme[k]);
    if (key) encore.push(`${cssVar}: var(--spice-${key}) !important;`);
  }
  const extra: string[] = [];
  if (scheme.sidebar) extra.push(`body, #main, .Root { background-color: var(--spice-sidebar) !important; }`);
  if (scheme.player) extra.push(`[data-testid="now-playing-bar"], footer { background-color: var(--spice-player) !important; }`);
  if (scheme.main) extra.push(`[data-testid="left-sidebar"] > *, .main-view-container, [data-testid="NPV_Panel_OpenDiv"] { background-color: var(--spice-main) !important; }`);
  if (scheme['selected-row']) extra.push(`[data-testid="tracklist-row"][aria-selected="true"] { background-color: rgba(var(--spice-rgb-selected-row), .3) !important; }`);

  return [
    `:root { ${vars.join(' ')} }`,
    // encore sets tokens on theme classes; target them as well as :root.
    `:root, .encore-dark-theme, .encore-dark-theme .encore-base-set, .encore-dark-theme .encore-inverted-light-set, .encore-layout-themes { ${encore.join(' ')} }`,
    ...extra,
  ].join('\n');
}

export function pickScheme(text: string, name: string): Scheme | null {
  const schemes = parseColorIni(text);
  if (!schemes.size) return null;
  return (name && schemes.get(name)) || schemes.values().next().value || null;
}
