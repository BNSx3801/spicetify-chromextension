// Content-script side of the page <-> content messaging.
import { PAGE_TAG, CONTENT_TAG, type PageMessage, type ContentMessage } from './protocol';

type Listener<T> = (v: T) => void;

const auth = {
  token: '',
  clientToken: '',
  spclientHost: 'spclient.wg.spotify.com',
};
let tokenWaiters: Array<(t: string) => void> = [];
const routeListeners = new Set<Listener<string>>();
const posListeners = new Set<Listener<Extract<PageMessage, { type: 'pos' | 'pos-none' }>>>();

export function startBridge() {
  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window || e.origin !== location.origin || e.data?.__spl !== PAGE_TAG) return;
    const msg = e.data as PageMessage;
    switch (msg.type) {
      case 'auth':
        auth.token = msg.token;
        tokenWaiters.forEach((w) => w(msg.token));
        tokenWaiters = [];
        break;
      case 'client-token':
        auth.clientToken = msg.clientToken;
        break;
      case 'spclient':
        auth.spclientHost = msg.host;
        break;
      case 'route':
        routeListeners.forEach((l) => l(msg.path));
        break;
      case 'pos':
      case 'pos-none':
        posListeners.forEach((l) => l(msg));
        break;
    }
  });
}

export function sendToPage(msg: ContentMessage) {
  window.postMessage({ __spl: CONTENT_TAG, ...msg }, location.origin);
}

/** Resolves with the latest access token the web player has used (waits up to `timeoutMs`). */
export function getToken(timeoutMs = 20000): Promise<string> {
  if (auth.token) return Promise.resolve(auth.token);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('No Spotify access token seen yet — try playing something or reloading.')), timeoutMs);
    tokenWaiters.push((tok) => {
      clearTimeout(t);
      resolve(tok);
    });
  });
}

export function getAuthExtras() {
  return { clientToken: auth.clientToken, spclientHost: auth.spclientHost };
}

export function onRoute(cb: Listener<string>) {
  routeListeners.add(cb);
  return () => routeListeners.delete(cb);
}

export function onPos(cb: Listener<Extract<PageMessage, { type: 'pos' | 'pos-none' }>>) {
  posListeners.add(cb);
  return () => posListeners.delete(cb);
}
