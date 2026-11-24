export interface Settings {
  theme: boolean;
  lyrics: boolean;
  sort: boolean;
  /** Disables blur/backdrop effects, Spotify Canvas videos and lyric background art. */
  lowPower: boolean;
  /** Paste of a Spicetify theme's color.ini (optional). */
  colorIni: string;
  /** Section of color.ini to use; empty = first section. */
  colorScheme: string;
  /** Paste of a Spicetify theme's user.css or your own snippets (optional). */
  userCss: string;
  /** Lyrics background: blurred album art or a solid color sampled from it. */
  lyricsBackground: 'art' | 'solid';
}

export const DEFAULTS: Settings = {
  theme: true,
  lyrics: true,
  sort: true,
  lowPower: false,
  colorIni: '',
  colorScheme: '',
  userCss: '',
  lyricsBackground: 'solid',
};

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULTS));
  return { ...DEFAULTS, ...(stored as Partial<Settings>) };
}

export async function saveSettings(s: Partial<Settings>): Promise<void> {
  await chrome.storage.local.set(s);
}

export function onSettingsChanged(cb: (s: Settings) => void) {
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'local') void loadSettings().then(cb);
  });
}
