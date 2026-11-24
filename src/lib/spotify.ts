// Calls Spotify's internal spclient endpoints with the web player's own token.
// Note: the public Web API (api.spotify.com/v1) rejects this token with 429, so it isn't used.
import { getToken, getAuthExtras } from './bridge';

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function spclient<T>(path: string): Promise<T> {
  const token = await getToken();
  const { clientToken, spclientHost } = getAuthExtras();
  const res = await fetch(`https://${spclientHost}${path}`, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      'app-platform': 'WebPlayer',
      ...(clientToken ? { 'client-token': clientToken } : {}),
    },
  });
  if (!res.ok) throw new ApiError(res.status, `${res.status} for ${path.split('?')[0]}`);
  return (await res.json()) as T;
}
