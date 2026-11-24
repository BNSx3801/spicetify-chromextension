import type { Settings } from '../../lib/settings';
import { SEL, $ } from '../../lib/selectors';
import { h, injectStyle, removeStyle, toast, waitFor } from '../../lib/ui';
import { onRoute, sendToPage } from '../../lib/bridge';
import { api, getAllPages, type PlaylistItem } from '../../lib/spotify';
import { SORTS, sortItems, type SortOption } from './sorters';
import css from './sort.css';

type Source = { kind: 'playlist'; id: string } | { kind: 'liked' };

function sourceFromPath(path: string): Source | null {
  const m = path.match(/^\/playlist\/([A-Za-z0-9]{22})/);
  if (m) return { kind: 'playlist', id: m[1] };
  if (path.startsWith('/collection/tracks')) return { kind: 'liked' };
  return null;
}

const ITEM_FIELDS =
  'next,items(added_at,is_local,track(id,uri,type,name,duration_ms,popularity,is_local,artists(name),album(name,release_date)))';

export class SortFeature {
  private enabled = false;
  private offRoute: (() => void) | null = null;
  private abort: AbortController | null = null;
  private obs: MutationObserver | null = null;
  private raf = 0;
  private btn: HTMLButtonElement | null = null;
  private menu: HTMLElement | null = null;
  private source: Source | null = null;
  private busy = false;

  private onDocClick = (e: MouseEvent) => {
    if (this.menu && !this.menu.contains(e.target as Node) && e.target !== this.btn) this.closeMenu();
  };

  enable(_s: Settings) {
    if (this.enabled) return;
    this.enabled = true;
    injectStyle('spl-sort-css', css);
    this.offRoute = onRoute((p) => this.route(p));
    this.route(location.pathname);
  }

  disable() {
    if (!this.enabled) return;
    this.enabled = false;
    this.offRoute?.();
    this.teardown();
    removeStyle('spl-sort-css');
  }

  private teardown() {
    this.abort?.abort();
    this.obs?.disconnect();
    cancelAnimationFrame(this.raf);
    this.closeMenu();
    this.btn?.remove();
    this.btn = null;
  }

  private async route(path: string) {
    this.teardown();
    this.source = sourceFromPath(path);
    if (!this.source) return;
    const abort = (this.abort = new AbortController());
    const bar = await waitFor(SEL.actionBar, { signal: abort.signal });
    if (!bar || abort.signal.aborted) return;
    this.inject();
    // Re-inject if React re-renders the action bar. Scoped to the main view.
    const root = $(SEL.mainView) ?? document.body;
    this.obs = new MutationObserver(() => {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => {
        this.raf = 0;
        if (!this.btn?.isConnected) this.inject();
      });
    });
    this.obs.observe(root, { childList: true, subtree: true });
  }

  private inject() {
    const bar = $(SEL.actionBar);
    if (!bar) return;
    if (!this.btn) {
      this.btn = h('button', { class: 'spl-sort-btn', textContent: 'Sort', type: 'button', title: 'Sort into a new playlist' });
      this.btn.addEventListener('click', () => (this.menu ? this.closeMenu() : this.openMenu()));
    }
    // Put it after the first group of controls (play/shuffle/more).
    const host = (bar.firstElementChild as HTMLElement | null) ?? bar;
    host.append(this.btn);
  }

  private openMenu() {
    if (!this.btn || this.busy) return;
    const desc = h('input', { type: 'checkbox' });
    const menu = h('div', { class: 'spl-sort-menu', role: 'menu' });
    for (const opt of SORTS) {
      const b = h('button', { textContent: opt.label, type: 'button' });
      b.addEventListener('click', () => {
        this.closeMenu();
        // Checkbox flips the option's natural direction.
        void this.run(opt, !!opt.defaultDesc !== desc.checked);
      });
      menu.append(b);
    }
    menu.append(h('hr'), h('label', {}, [desc, 'Reverse direction']));
    const r = this.btn.getBoundingClientRect();
    menu.style.left = `${Math.round(r.left)}px`;
    menu.style.top = `${Math.round(r.bottom + 6)}px`;
    document.body.append(menu);
    // Keep on screen.
    const mr = menu.getBoundingClientRect();
    if (mr.bottom > innerHeight - 8) menu.style.top = `${Math.max(8, Math.round(r.top - mr.height - 6))}px`;
    this.menu = menu;
    setTimeout(() => document.addEventListener('click', this.onDocClick, true));
  }

  private closeMenu() {
    this.menu?.remove();
    this.menu = null;
    document.removeEventListener('click', this.onDocClick, true);
  }

  private async run(opt: SortOption, desc: boolean) {
    const source = this.source;
    if (!source || this.busy) return;
    this.busy = true;
    try {
      toast('Reading tracks…', { sticky: true });
      const progress = (n: number) => toast(`Reading tracks… ${n}`, { sticky: true });
      let name: string;
      let items: PlaylistItem[];
      if (source.kind === 'playlist') {
        name = (await api<{ name: string }>(`/playlists/${source.id}?fields=name`)).name;
        items = await getAllPages<PlaylistItem>(
          `https://api.spotify.com/v1/playlists/${source.id}/tracks?limit=100&additional_types=track,episode&fields=${encodeURIComponent(ITEM_FIELDS)}`,
          progress,
        );
      } else {
        name = 'Liked Songs';
        const liked = await getAllPages<{ added_at: string; track: PlaylistItem['track'] }>(
          'https://api.spotify.com/v1/me/tracks?limit=50',
          progress,
        );
        items = liked.map((l) => ({ added_at: l.added_at, is_local: false, track: l.track }));
      }

      const usable = items.filter((it) => it.track?.uri && !it.is_local && !it.track.is_local);
      const skipped = items.length - usable.length;
      if (!usable.length) throw new Error('No sortable tracks in this playlist.');
      const sorted = sortItems(usable, opt, desc);

      toast('Creating playlist…', { sticky: true });
      const me = await api<{ id: string }>('/me');
      const label = opt.shuffle ? 'shuffled' : `by ${opt.label.toLowerCase()}${desc ? ' ↓' : ' ↑'}`;
      const created = await api<{ id: string }>(`/users/${encodeURIComponent(me.id)}/playlists`, {
        method: 'POST',
        body: JSON.stringify({ name: `${name} (${label})`, public: false, description: `Sorted copy of ${name}, made by Spicetify Lite.` }),
      });

      const uris = sorted.map((it) => it.track!.uri);
      for (let i = 0; i < uris.length; i += 100) {
        toast(`Adding tracks… ${Math.min(i + 100, uris.length)}/${uris.length}`, { sticky: true });
        await api(`/playlists/${created.id}/tracks`, { method: 'POST', body: JSON.stringify({ uris: uris.slice(i, i + 100) }) });
      }

      const t = toast(`Created “${name} (${label})” with ${uris.length} tracks${skipped ? ` (${skipped} local/unavailable skipped)` : ''}. `);
      const open = h('a', { href: `/playlist/${created.id}`, textContent: 'Open' });
      open.addEventListener('click', (e) => {
        e.preventDefault();
        sendToPage({ type: 'navigate', path: `/playlist/${created.id}` });
      });
      t.append(open);
    } catch (e) {
      console.error('[spicetify-lite] sort', e);
      toast(`Sort failed: ${e instanceof Error ? e.message : String(e)}`, { error: true });
    } finally {
      this.busy = false;
    }
  }
}
