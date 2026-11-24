// All web-player DOM hooks live here. Spotify changes markup often; when something
// stops appearing, this is the only file that should need updating.
// Prefer data-testid / aria attributes over generated class names.
// Each entry is a list of alternatives tried in order (NOT a CSS selector list, whose
// match order would follow the document instead of our preference).
export const SEL = {
  nowPlayingBar: ['[data-testid="now-playing-bar"]'],
  nowPlayingWidget: ['[data-testid="now-playing-widget"]', '[data-testid="now-playing-bar"] [data-testid="CoverSlotCollapsed__container"]'],
  title: ['[data-testid="context-item-info-title"]', '[data-testid="context-item-link"]'],
  artist: ['[data-testid="context-item-info-artist"]', '[data-testid="context-item-info-subtitles"]'],
  cover: ['[data-testid="cover-art-image"]', 'img'],
  playbackPosition: ['[data-testid="playback-position"]'],
  playbackDuration: ['[data-testid="playback-duration"]'],
  /** Lyrics button goes right before the first of these that exists (Spotify's mic appears only while playing). */
  extraControls: ['[data-testid="lyrics-button"]', '[data-testid="control-button-queue"]'],
  /** Marks the right-hand controls row: its nearest ancestor holding this is where our button lives. */
  volume: ['[data-testid="volume-bar"]'],
} as const;

export function $(sels: readonly string[], root: ParentNode = document): HTMLElement | null {
  for (const s of sels) {
    const el = root.querySelector<HTMLElement>(s);
    if (el) return el;
  }
  return null;
}

/** Parses "m:ss" / "h:mm:ss" into ms; null for "-:--" etc. */
export function parseClock(text: string | null | undefined): number | null {
  if (!text) return null;
  const parts = text.trim().split(':').map(Number);
  if (!parts.length || parts.some(isNaN)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0) * 1000;
}
