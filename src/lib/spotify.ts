// Thin Spotify API client using the web player's own access token.
import { getToken, getAuthExtras } from './bridge';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(url: string, init: RequestInit = {}, extraHeaders: Record<string, string> = {}): Promise<T> {
  const token = await getToken();
  const res = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...extraHeaders,
    },
  });
  if (res.status === 429) {
    const wait = Number(res.headers.get('retry-after') ?? '2');
    await new Promise((r) => setTimeout(r, Math.min(wait, 30) * 1000));
    return request<T>(url, init, extraHeaders);
  }
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${res.statusText} for ${new URL(url).pathname}`);
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = <T>(path: string, init?: RequestInit) =>
  request<T>(path.startsWith('http') ? path : `https://api.spotify.com/v1${path}`, init);

export function spclient<T>(path: string): Promise<T> {
  const { clientToken, spclientHost } = getAuthExtras();
  return request<T>(`https://${spclientHost}${path}`, {}, {
    'app-platform': 'WebPlayer',
    ...(clientToken ? { 'client-token': clientToken } : {}),
  });
}

// ---------- types (only the fields we use) ----------
export interface Image { url: string; width?: number | null }
export interface Track {
  id: string | null;
  uri: string;
  type: 'track' | 'episode';
  name: string;
  duration_ms: number;
  popularity?: number;
  artists?: { name: string }[];
  album?: { name: string; release_date?: string; images?: Image[] };
  is_local?: boolean;
}
export interface PlaylistItem { added_at: string | null; is_local: boolean; track: Track | null }
interface Paging<T> { items: T[]; next: string | null }

export function getTrack(id: string) {
  return api<Track>(`/tracks/${id}`);
}

export async function getAllPages<T>(firstUrl: string, onProgress?: (n: number) => void): Promise<T[]> {
  const out: T[] = [];
  let url: string | null = firstUrl;
  while (url) {
    const page: Paging<T> = await api<Paging<T>>(url);
    out.push(...page.items);
    onProgress?.(out.length);
    url = page.next;
  }
  return out;
}
