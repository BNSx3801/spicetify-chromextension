// Tracks playback position with as little work as possible.
// Primary source: anchors from the page's media element (seek/pause/timeupdate ~4Hz).
// Fallback: the 1-second-resolution position text in the now-playing bar, used when no media
// element is visible or when the media time disagrees with the UI (e.g. preloaded elements).
import { onPos, sendToPage } from '../../lib/bridge';
import { SEL, $ } from '../../lib/selectors';

interface Anchor { pos: number; at: number; playing: boolean; rate: number }

function parseClock(text: string | null | undefined): number | null {
  if (!text) return null;
  const parts = text.trim().split(':').map(Number);
  if (parts.some(isNaN)) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0) * 1000;
}

export class PositionTracker {
  private media: Anchor | null = null;
  private dom: Anchor | null = null;
  private domText = '';
  private domChangedAt = 0;
  private useDom = false;
  private pollTimer = 0;
  private offPos: (() => void) | null = null;

  constructor(private onAnchor: () => void) {}

  start() {
    this.offPos = onPos((m) => {
      if (m.type === 'pos-none') return;
      this.media = { pos: m.positionMs, at: performance.now(), playing: m.playing, rate: m.rate };
      this.validate();
      if (!this.useDom) this.onAnchor();
    });
    sendToPage({ type: 'pos-sub', on: true });
    // 4Hz text poll: one querySelector + string compare. Only runs while lyrics are open.
    this.pollTimer = window.setInterval(() => this.pollDom(), 250);
    this.pollDom();
  }

  stop() {
    sendToPage({ type: 'pos-sub', on: false });
    this.offPos?.();
    clearInterval(this.pollTimer);
    this.media = this.dom = null;
  }

  private pollDom() {
    const text = $(SEL.playbackPosition)?.textContent ?? '';
    const now = performance.now();
    if (text !== this.domText) {
      const ms = parseClock(text);
      const prev = this.domText;
      this.domText = text;
      if (ms == null) return;
      // A one-second step means the second just ticked over, so the anchor is exact.
      const prevMs = parseClock(prev);
      const ticked = prevMs != null && ms - prevMs === 1000;
      this.domChangedAt = now;
      this.dom = { pos: ms + (ticked ? 0 : 500), at: now, playing: true, rate: 1 };
      if (this.useDom || !this.media) this.onAnchor();
    } else if (this.dom && this.dom.playing && now - this.domChangedAt > 1500) {
      // Text has not moved for >1.5s: paused somewhere inside the displayed second.
      const shownMs = parseClock(text) ?? this.dom.pos;
      this.dom = { pos: Math.min(this.project(this.dom, now), shownMs + 999), at: now, playing: false, rate: 1 };
      if (this.useDom || !this.media) this.onAnchor();
    }
  }

  /** Switch to DOM mode if media-element time drifts from the UI clock by >2.5s. */
  private validate() {
    if (!this.media || !this.dom) return;
    const now = performance.now();
    const diff = Math.abs(this.project(this.media, now) - this.project(this.dom, now));
    this.useDom = diff > 2500;
  }

  private project(a: Anchor, now: number) {
    return a.playing ? a.pos + (now - a.at) * a.rate : a.pos;
  }

  private current(): Anchor | null {
    return this.useDom || !this.media ? this.dom : this.media;
  }

  get positionMs(): number {
    const a = this.current();
    return a ? this.project(a, performance.now()) : 0;
  }

  get playing(): boolean {
    return this.current()?.playing ?? false;
  }

  get rate(): number {
    return this.current()?.rate ?? 1;
  }
}
