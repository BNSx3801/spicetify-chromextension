// Detects the currently playing track id from the now-playing bar, only while active.
import { SEL, $ } from '../../lib/selectors';
import { api } from '../../lib/spotify';

const TRACK_RE = /(?:spotify:track:|\/track\/)([A-Za-z0-9]{22})/;

function readFromDom(): string | null {
  for (const a of document.querySelectorAll<HTMLAnchorElement>(SEL.nowPlayingLinks)) {
    const m = decodeURIComponent(a.getAttribute('href') ?? '').match(TRACK_RE);
    if (m) return m[1];
  }
  return null;
}

async function readFromApi(): Promise<string | null> {
  const res = await api<{ item?: { id?: string } } | undefined>('/me/player/currently-playing').catch(() => undefined);
  return res?.item?.id ?? null;
}

export class TrackWatcher {
  private obs: MutationObserver | null = null;
  private current: string | null = null;
  private titleKey = '';
  private raf = 0;

  constructor(private onChange: (id: string | null) => void) {}

  start() {
    const target = $(SEL.nowPlayingWidget) ?? $(SEL.nowPlayingBar) ?? document.body;
    this.obs = new MutationObserver(() => {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        void this.check();
      });
    });
    // The widget subtree is small (cover, title, artist) so this fires only on track changes.
    this.obs.observe(target, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'src'] });
    void this.check(true);
  }

  stop() {
    this.obs?.disconnect();
    cancelAnimationFrame(this.raf);
    this.current = null;
    this.titleKey = '';
  }

  private async check(force = false) {
    const domId = readFromDom();
    let id = domId;
    if (!id) {
      // No id in the markup: fall back to the API, but only when the visible title changes.
      const key = $(SEL.nowPlayingWidget)?.textContent ?? '';
      if (!force && key === this.titleKey) return;
      this.titleKey = key;
      id = await readFromApi();
    }
    if (id !== this.current || force) {
      this.current = id;
      this.onChange(id);
    }
  }
}
