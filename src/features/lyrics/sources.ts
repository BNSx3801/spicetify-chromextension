import { spclient, ApiError, type Track } from '../../lib/spotify';
import type { BackgroundRequest } from '../../lib/protocol';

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
    if (e instanceof ApiError && (e.status === 404 || e.status === 403)) return null;
    console.warn('[spicetify-lite] Spotify lyrics failed, trying LRCLIB', e);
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

interface LrclibResponse { syncedLyrics?: string | null; plainLyrics?: string | null; instrumental?: boolean }

async function fromLrclib(track: Track): Promise<Lyrics | null> {
  const req: BackgroundRequest = {
    type: 'lrclib',
    params: {
      track_name: track.name,
      artist_name: track.artists?.map((a) => a.name).join(', ') ?? '',
      album_name: track.album?.name ?? '',
      duration: String(Math.round(track.duration_ms / 1000)),
    },
  };
  const res = (await chrome.runtime.sendMessage(req)) as { ok: boolean; data?: LrclibResponse } | undefined;
  const data = res?.ok ? res.data : undefined;
  if (!data) return null;
  if (data.syncedLyrics) {
    const lines = parseLrc(data.syncedLyrics);
    if (lines.length) return { synced: true, lines, source: 'LRCLIB' };
  }
  if (data.plainLyrics) {
    return { synced: false, lines: data.plainLyrics.split(/\r?\n/).map((text) => ({ startMs: 0, text })), source: 'LRCLIB' };
  }
  return null;
}

export async function loadLyrics(track: Track): Promise<Lyrics | null> {
  if (track.id) {
    const sp = await fromSpotify(track.id);
    if (sp?.synced) return sp;
    const lr = await fromLrclib(track).catch(() => null);
    return lr?.synced ? lr : sp ?? lr;
  }
  return fromLrclib(track).catch(() => null);
}
