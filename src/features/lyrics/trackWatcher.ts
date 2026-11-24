// Reads the current track from the now-playing bar (no Web API: the web player's token is
// rate-limited there). Runs only while the lyrics panel is open.
import { SEL, $, parseClock } from '../../lib/selectors';

export interface NowPlaying {
  /** Spotify track id when the markup exposes one (enables Spotify's own lyrics). */
  id: string | null;
  title: string;
  artist: string;
  durationMs: number | null;
  coverUrl: string | null;
}

const TRACK_RE = /(?:spotify:track:|\/track\/)([A-Za-z0-9]{22})/;

export function readNowPlaying(): NowPlaying | null {
  const widget = $(SEL.nowPlayingWidget);
  const bar = $(SEL.nowPlayingBar);
  const root = widget ?? bar;
  if (!root) return null;
  const title = $(SEL.title, root)?.textContent?.trim() ?? '';
  if (!title) return null;

  let id: string | null = null;
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const m = decodeURIComponent(a.getAttribute('href') ?? '').match(TRACK_RE);
    if (m) {
      id = m[1];
      break;
    }
  }
  const img = $(SEL.cover, root) as HTMLImageElement | null;
  return {
    id,
    title,
    artist: $(SEL.artist, root)?.textContent?.trim() ?? '',
    durationMs: parseClock($(SEL.playbackDuration)?.textContent),
    coverUrl: img?.currentSrc || img?.src || null,
  };
}

const keyOf = (np: NowPlaying | null) => (np ? np.id ?? `${np.title}\u0000${np.artist}` : '');

export class TrackWatcher {
  private obs: MutationObserver | null = null;
  private key = '\u0001';
  private raf = 0;
  private retry = 0;

  constructor(private onChange: (np: NowPlaying | null) => void) {}

  start() {
    const target = $(SEL.nowPlayingBar) ?? document.body;
    this.obs = new MutationObserver(() => {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        this.check();
      });
    });
    // Fires about once a second (the position text) plus on track changes; each check is a few querySelectors.
    this.obs.observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href', 'src'] });
    this.check();
  }

  stop() {
    this.obs?.disconnect();
    cancelAnimationFrame(this.raf);
    clearTimeout(this.retry);
    this.key = '\u0001';
  }

  private check() {
    const np = readNowPlaying();
    const key = keyOf(np);
    if (key === this.key) return;
    this.key = key;
    // Duration text often updates a beat after the title; give it a moment for LRCLIB matching.
    clearTimeout(this.retry);
    if (np && np.durationMs == null) {
      this.retry = window.setTimeout(() => this.onChange(readNowPlaying() ?? np), 800);
    } else {
      this.onChange(np);
    }
  }
}
