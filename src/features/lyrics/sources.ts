import { spclient, ApiError } from '../../lib/spotify';
import type { BackgroundRequest } from '../../lib/protocol';
import type { NowPlaying } from './trackWatcher';

export interface LyricLine { startMs: number; text: string }
export interface Lyrics { synced: boolean; lines: LyricLine[]; source: 'Spotify' | 'LRCLIB' }

interface ColorLyricsResponse {
  lyrics?: { syncType?: string; lines?: { startTimeMs: string; words: string }[] };
}

async function fromSpotify(trackId: string): Promise<Lyrics | null> {
  try {
    const res = await spclient<ColorLyricsResponse>(
      `/color-lyrics/v2/track/${trackId}?format=json&vocalRemoval=false&market=from_token`,
    );
    const lines = res?.lyrics?.lines;
    if (!lines?.length) return null;
    return {
      synced: res.lyrics!.syncType === 'LINE_SYNCED',
      lines: lines.map((l) => ({ startMs: Number(l.startTimeMs) || 0, text: l.words === '♪' ? '' : l.words })),
      source: 'Spotify',
    };
  } catch (e) {
    if (!(e instanceof ApiError && (e.status === 404 || e.status === 403))) {
      console.warn('[spicetify-lite] Spotify lyrics failed, trying LRCLIB', e);
    }
    return null;
  }
}

export function parseLrc(lrc: string): LyricLine[] {
  const out: LyricLine[] = [];
  const stamp = /\[(\d+):(\d+(?:\.\d+)?)\]/g;
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(stamp)];
    if (!stamps.length) continue;
    const text = raw.replace(stamp, '').trim();
    for (const m of stamps) out.push({ startMs: Math.round((Number(m[1]) * 60 + Number(m[2])) * 1000), text });
  }
  return out.sort((a, b) => a.startMs - b.startMs);
}

interface LrclibRecord { duration?: number; syncedLyrics?: string | null; plainLyrics?: string | null }

async function lrclib<T>(endpoint: 'get' | 'search', params: Record<string, string>): Promise<T | null> {
  const req: BackgroundRequest = { type: 'lrclib', endpoint, params };
  const res = (await chrome.runtime.sendMessage(req)) as { ok: boolean; data?: T } | undefined;
  return res?.ok ? res.data ?? null : null;
}

function toLyrics(rec: LrclibRecord | null): Lyrics | null {
  if (!rec) return null;
  if (rec.syncedLyrics) {
    const lines = parseLrc(rec.syncedLyrics);
    if (lines.length) return { synced: true, lines, source: 'LRCLIB' };
  }
  if (rec.plainLyrics) {
    return { synced: false, lines: rec.plainLyrics.split(/\r?\n/).map((text) => ({ startMs: 0, text })), source: 'LRCLIB' };
  }
  return null;
}

/** Picks the best search hit: synced first, then closest duration (within 5s when known). */
export function pickBest(hits: LrclibRecord[], durationMs: number | null): LrclibRecord | null {
  const dur = durationMs != null ? durationMs / 1000 : null;
  const scored = hits
    .filter((h) => dur == null || h.duration == null || Math.abs(h.duration - dur) <= 5)
    .map((h) => ({ h, s: (h.syncedLyrics ? 0 : 1000) + (dur != null && h.duration != null ? Math.abs(h.duration - dur) : 0) }))
    .sort((a, b) => a.s - b.s);
  return scored[0]?.h ?? null;
}

async function fromLrclib(np: NowPlaying): Promise<Lyrics | null> {
  // The bar shows artists as "A, B"; LRCLIB matches best on the primary artist.
  const artist = np.artist.split(',')[0].trim();
  const params: Record<string, string> = { track_name: np.title, artist_name: artist };
  if (np.durationMs != null) params.duration = String(Math.round(np.durationMs / 1000));
  const exact = toLyrics(await lrclib<LrclibRecord>('get', params));
  if (exact?.synced) return exact;
  const hits = await lrclib<LrclibRecord[]>('search', { track_name: np.title, artist_name: artist });
  return toLyrics(pickBest(hits ?? [], np.durationMs)) ?? exact;
}

export async function loadLyrics(np: NowPlaying): Promise<Lyrics | null> {
  const sp = np.id ? await fromSpotify(np.id) : null;
  if (sp?.synced) return sp;
  const lr = await fromLrclib(np).catch(() => null);
  return lr?.synced ? lr : sp ?? lr;
}
