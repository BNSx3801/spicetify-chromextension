import type { Settings } from '../../lib/settings';
import { SEL, $ } from '../../lib/selectors';
import { h, injectStyle, removeStyle, waitFor } from '../../lib/ui';
import { api, getTrack, type Track } from '../../lib/spotify';
import { PositionTracker } from './position';
import { TrackWatcher } from './trackWatcher';
import { loadLyrics, type Lyrics } from './sources';
import css from './lyrics.css';

export class LyricsFeature {
  private settings!: Settings;
  private enabled = false;
  private btn: HTMLButtonElement | null = null;
  private barObs: MutationObserver | null = null;
  private barRaf = 0;

  // panel state (only while open)
  private panel: HTMLElement | null = null;
  private art!: HTMLElement;
  private titleEl!: HTMLElement;
  private srcEl!: HTMLElement;
  private viewport!: HTMLElement;
  private linesEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private tracker: PositionTracker | null = null;
  private watcher: TrackWatcher | null = null;
  private lyrics: Lyrics | null = null;
  private currentTrack: Track | null = null;
  private lineEls: HTMLElement[] = [];
  private active = -2;
  private timer = 0;
  private loadSeq = 0;

  private onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && this.panel) this.close();
    else if (e.altKey && e.code === 'KeyL') {
      e.preventDefault();
      this.toggle();
    }
  };
  private onVisibility = () => {
    if (document.hidden) clearTimeout(this.timer);
    else this.schedule();
  };

  enable(s: Settings) {
    this.settings = s;
    if (this.enabled) return this.updateSettings(s);
    this.enabled = true;
    injectStyle('spl-lyrics-css', css);
    document.addEventListener('keydown', this.onKey, true);
    void this.mountButton();
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.close();
    document.removeEventListener('keydown', this.onKey, true);
    this.barObs?.disconnect();
    this.btn?.remove();
    this.btn = null;
    removeStyle('spl-lyrics-css');
  }

  updateSettings(s: Settings) {
    this.settings = s;
    if (this.panel) {
      this.panel.classList.toggle('spl-lyrics--lowpower', s.lowPower);
      if (this.currentTrack) this.applyBackground(this.currentTrack);
    }
  }

  // ---------- button ----------
  private async mountButton() {
    const bar = await waitForBar();
    if (!this.enabled) return;
    this.ensureButton();
    if (bar) {
      // Spotify sometimes re-renders the bar; re-insert the button if it disappears.
      this.barObs = new MutationObserver(() => {
        if (this.barRaf) return;
        this.barRaf = requestAnimationFrame(() => {
          this.barRaf = 0;
          if (!this.btn?.isConnected || this.btn.classList.contains('spl-lyrics-btn--floating')) this.ensureButton();
        });
      });
      this.barObs.observe(bar, { childList: true, subtree: true });
    }
  }

  private ensureButton() {
    if (!this.btn) {
      this.btn = h('button', { class: 'spl-lyrics-btn', title: 'Lyrics (Alt+L)', textContent: 'LRC', type: 'button' });
      this.btn.setAttribute('aria-pressed', 'false');
      this.btn.addEventListener('click', () => this.toggle());
    }
    const anchor = $(SEL.extraControls);
    if (anchor?.parentElement) {
      this.btn.classList.remove('spl-lyrics-btn--floating');
      if (this.btn.nextElementSibling !== anchor) anchor.parentElement.insertBefore(this.btn, anchor);
    } else if (!this.btn.isConnected) {
      this.btn.classList.add('spl-lyrics-btn--floating');
      document.body.append(this.btn);
    }
  }

  // ---------- panel ----------
  toggle() {
    if (this.panel) this.close();
    else this.open();
  }

  private open() {
    const barH = $(SEL.nowPlayingBar)?.getBoundingClientRect().height ?? 90;
    this.art = h('div', { class: 'spl-lyrics__art' });
    this.titleEl = h('div', { class: 'spl-lyrics__title' });
    this.srcEl = h('div', { class: 'spl-lyrics__src' });
    const close = h('button', { class: 'spl-lyrics__close', textContent: '×', title: 'Close (Esc)', type: 'button' });
    close.addEventListener('click', () => this.close());
    this.linesEl = h('div', { class: 'spl-lyrics__lines' });
    this.statusEl = h('div', { class: 'spl-lyrics__status' });
    this.viewport = h('div', { class: 'spl-lyrics__viewport' }, [this.linesEl, this.statusEl]);
    this.linesEl.addEventListener('click', (e) => this.onLineClick(e));
    this.panel = h('div', { class: 'spl-lyrics' }, [
      this.art,
      h('div', { class: 'spl-lyrics__head' }, [this.titleEl, this.srcEl, close]),
      this.viewport,
    ]);
    this.panel.style.setProperty('--spl-bar-h', `${Math.round(barH)}px`);
    this.panel.classList.toggle('spl-lyrics--lowpower', this.settings.lowPower);
    document.body.append(this.panel);
    this.btn?.setAttribute('aria-pressed', 'true');

    this.tracker = new PositionTracker(() => this.schedule());
    this.tracker.start();
    this.watcher = new TrackWatcher((id) => void this.loadTrack(id));
    this.watcher.start();
    document.addEventListener('visibilitychange', this.onVisibility);
  }

  private close() {
    if (!this.panel) return;
    clearTimeout(this.timer);
    this.tracker?.stop();
    this.watcher?.stop();
    this.tracker = this.watcher = null;
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.panel.remove();
    this.panel = null;
    this.lyrics = null;
    this.lineEls = [];
    this.currentTrack = null;
    this.loadSeq++;
    this.btn?.setAttribute('aria-pressed', 'false');
  }

  private async loadTrack(id: string | null) {
    const seq = ++this.loadSeq;
    this.lyrics = null;
    this.lineEls = [];
    this.linesEl.replaceChildren();
    this.srcEl.textContent = '';
    if (!id) {
      this.setStatus('Nothing playing');
      return;
    }
    this.setStatus('Loading lyrics…');
    try {
      const track = await getTrack(id);
      if (seq !== this.loadSeq) return;
      this.currentTrack = track;
      this.titleEl.replaceChildren(
        h('b', { textContent: track.name }),
        h('span', { textContent: track.artists?.map((a) => a.name).join(', ') ?? '' }),
      );
      this.applyBackground(track);
      const lyrics = await loadLyrics(track);
      if (seq !== this.loadSeq) return;
      if (!lyrics) return this.setStatus('No lyrics found for this track');
      this.lyrics = lyrics;
      this.srcEl.textContent = `${lyrics.synced ? 'Synced' : 'Unsynced'} · ${lyrics.source}`;
      this.render();
    } catch (e) {
      if (seq !== this.loadSeq) return;
      console.error('[spicetify-lite] lyrics', e);
      this.setStatus(e instanceof Error ? e.message : 'Failed to load lyrics');
    }
  }

  private setStatus(text: string) {
    this.statusEl.textContent = text;
    this.statusEl.hidden = !text;
  }

  private applyBackground(track: Track) {
    if (!this.panel) return;
    const img = track.album?.images?.slice().sort((a, b) => (a.width ?? 0) - (b.width ?? 0))[0]?.url;
    const useArt = this.settings.lyricsBackground === 'art' && !this.settings.lowPower;
    this.art.style.backgroundImage = useArt && img ? `url("${img}")` : '';
    this.art.hidden = !useArt;
    this.panel.style.removeProperty('--spl-bg');
    if (!useArt && img) {
      void averageColor(img).then((c) => {
        if (c && this.panel && this.currentTrack === track) this.panel.style.setProperty('--spl-bg', c);
      });
    }
  }

  private render() {
    const lyrics = this.lyrics!;
    this.setStatus('');
    this.viewport.classList.toggle('spl-lyrics__viewport--scroll', !lyrics.synced);
    this.lineEls = lyrics.lines.map((l, i) => {
      const el = h('div', { class: 'spl-lyrics__line', textContent: l.text });
      if (!l.text) el.classList.add('spl-lyrics__line--gap');
      el.dataset.i = String(i);
      return el;
    });
    this.linesEl.replaceChildren(...this.lineEls);
    this.linesEl.style.transform = '';
    this.active = -2;
    if (lyrics.synced) this.schedule();
    else this.viewport.scrollTop = 0;
  }

  /** Updates the active line, then sleeps until the next line starts. No per-frame work. */
  private schedule() {
    clearTimeout(this.timer);
    const lyrics = this.lyrics;
    if (!lyrics?.synced || !this.tracker || document.hidden) return;
    const pos = this.tracker.positionMs;
    const idx = findLine(lyrics.lines, pos);
    if (idx !== this.active) this.setActive(idx);
    const next = lyrics.lines[idx + 1];
    if (next && this.tracker.playing) {
      const delay = (next.startMs - pos) / (this.tracker.rate || 1);
      this.timer = window.setTimeout(() => this.schedule(), Math.max(16, delay + 10));
    }
  }

  private setActive(idx: number) {
    const prev = this.active;
    this.active = idx;
    const lo = Math.max(0, Math.min(prev, idx));
    const hi = Math.max(prev, idx);
    // Only touch lines whose state changed (usually 2).
    const from = prev < 0 || Math.abs(idx - prev) > 1 ? 0 : lo;
    const to = prev < 0 || Math.abs(idx - prev) > 1 ? this.lineEls.length - 1 : hi;
    for (let i = from; i <= to; i++) {
      const el = this.lineEls[i];
      if (!el) continue;
      el.classList.toggle('spl-lyrics__line--active', i === idx);
      el.classList.toggle('spl-lyrics__line--past', i < idx);
    }
    const target = this.lineEls[Math.max(0, idx)];
    if (target) {
      const y = target.offsetTop + target.offsetHeight / 2 - this.viewport.clientHeight * 0.4;
      this.linesEl.style.transform = `translate3d(0, ${-Math.max(0, y)}px, 0)`;
    }
  }

  private onLineClick(e: MouseEvent) {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.spl-lyrics__line');
    if (!el || !this.lyrics?.synced) return;
    const line = this.lyrics.lines[Number(el.dataset.i)];
    if (line) void api(`/me/player/seek?position_ms=${line.startMs}`, { method: 'PUT' }).catch(() => {});
  }
}

function findLine(lines: { startMs: number }[], pos: number): number {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].startMs <= pos) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

function waitForBar(): Promise<HTMLElement | null> {
  return waitFor(SEL.nowPlayingBar, { timeoutMs: 30000 });
}

async function averageColor(url: string): Promise<string | null> {
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = c.height = 8;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0, 8, 8);
    const d = ctx.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i];
      g += d[i + 1];
      b += d[i + 2];
    }
    const n = d.length / 4;
    // Darken so white text stays readable.
    const k = 0.45;
    return `rgb(${Math.round((r / n) * k)}, ${Math.round((g / n) * k)}, ${Math.round((b / n) * k)})`;
  } catch {
    return null;
  }
}
