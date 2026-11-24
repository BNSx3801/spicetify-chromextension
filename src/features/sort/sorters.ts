import type { PlaylistItem } from '../../lib/spotify';

export interface SortOption {
  id: string;
  label: string;
  /** Natural direction is ascending unless `defaultDesc`. */
  defaultDesc?: boolean;
  key?: (it: PlaylistItem) => string | number;
  shuffle?: boolean;
}

const str = (s: string | undefined) => (s ?? '').toLocaleLowerCase();
// "2019", "2019-04", "2019-04-12" -> sortable "2019-04-12"
const date = (d: string | undefined) => (d ? d.padEnd(10, d.length === 4 ? '-01-01' : '-01').slice(0, 10) : '');

export const SORTS: SortOption[] = [
  { id: 'release', label: 'Release date', defaultDesc: true, key: (it) => date(it.track?.album?.release_date) },
  { id: 'popularity', label: 'Popularity', defaultDesc: true, key: (it) => it.track?.popularity ?? -1 },
  { id: 'added', label: 'Date added', defaultDesc: true, key: (it) => it.added_at ?? '' },
  { id: 'title', label: 'Title', key: (it) => str(it.track?.name) },
  { id: 'artist', label: 'Artist', key: (it) => str(it.track?.artists?.[0]?.name) },
  { id: 'album', label: 'Album', key: (it) => str(it.track?.album?.name) },
  { id: 'duration', label: 'Duration', key: (it) => it.track?.duration_ms ?? 0 },
  { id: 'shuffle', label: 'True shuffle', shuffle: true },
];

export function sortItems(items: PlaylistItem[], opt: SortOption, desc: boolean): PlaylistItem[] {
  const out = items.slice();
  if (opt.shuffle) {
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }
  const key = opt.key!;
  const dir = desc ? -1 : 1;
  // Stable sort; ties keep the original playlist order.
  return out
    .map((it, i) => ({ it, i, k: key(it) }))
    .sort((a, b) => {
      const c = typeof a.k === 'number' && typeof b.k === 'number' ? a.k - b.k : String(a.k).localeCompare(String(b.k));
      return c !== 0 ? c * dir : a.i - b.i;
    })
    .map((x) => x.it);
}
