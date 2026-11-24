// All web-player DOM hooks live here. Spotify changes markup often; when something
// stops appearing, this is the only file that should need updating.
// Prefer data-testid / aria attributes over generated class names.
export const SEL = {
  nowPlayingBar: '[data-testid="now-playing-bar"], footer',
  nowPlayingWidget: '[data-testid="now-playing-widget"]',
  /** Links inside the widget; one of them carries the track URI or /track/ID. */
  nowPlayingLinks: '[data-testid="now-playing-widget"] a[href]',
  playbackPosition: '[data-testid="playback-position"]',
  /** Buttons area on the right of the now-playing bar (lyrics, queue, devices...). */
  extraControls: '[data-testid="lyrics-button"], [data-testid="control-button-queue"]',
  mainView: 'main, [data-testid="main-view-container"], .main-view-container',
  actionBar: '[data-testid="action-bar-row"]',
} as const;

export function $(sel: string, root: ParentNode = document): HTMLElement | null {
  return root.querySelector<HTMLElement>(sel);
}
