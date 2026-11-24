// Runs in the page's MAIN world at document_start.
// Observes (never modifies) the web player's own requests to pick up its access token,
// and reports playback position anchors on demand.
import { PAGE_TAG, CONTENT_TAG, type PageMessage, type ContentMessage } from '../lib/protocol';

// Hooks must be installed once per page, even if this file is injected again after an
// extension reload; later content scripts get current state via the 'hello' message.
const w = window as unknown as { __splPageInstalled?: boolean };
if (!w.__splPageInstalled) {
  w.__splPageInstalled = true;
  install();
}

function install() {
  function post(msg: PageMessage) {
    window.postMessage({ __spl: PAGE_TAG, ...msg }, location.origin);
  }

  // ---------- token capture ----------
  let lastToken = '';
  let lastClientToken = '';
  let lastSpclient = '';

  function readHeader(h: HeadersInit | undefined | null, name: string): string | null {
    if (!h) return null;
    if (h instanceof Headers) return h.get(name);
    if (Array.isArray(h)) {
      const e = h.find(([k]) => k.toLowerCase() === name);
      return e ? e[1] : null;
    }
    for (const k of Object.keys(h)) if (k.toLowerCase() === name) return (h as Record<string, string>)[k];
    return null;
  }

  function inspect(url: string, headers: HeadersInit | undefined | null) {
    const auth = readHeader(headers, 'authorization');
    if (auth && auth.startsWith('Bearer ')) {
      const token = auth.slice(7);
      if (token !== lastToken) {
        lastToken = token;
        post({ type: 'auth', token });
      }
    }
    const ct = readHeader(headers, 'client-token');
    if (ct && ct !== lastClientToken) {
      lastClientToken = ct;
      post({ type: 'client-token', clientToken: ct });
    }
    try {
      const host = new URL(url, location.href).hostname;
      if (host.includes('spclient') && host !== lastSpclient) {
        lastSpclient = host;
        post({ type: 'spclient', host });
      }
    } catch {
      /* ignore */
    }
  }

  const origFetch = window.fetch;
  window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    try {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (input instanceof Request) inspect(url, input.headers);
      inspect(url, init?.headers);
    } catch {
      /* never break the page */
    }
    return origFetch.call(this, input, init);
  } as typeof fetch;

  const xhrUrls = new WeakMap<XMLHttpRequest, string>();
  const origOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: unknown[]) {
    xhrUrls.set(this, String(args[1]));
    return (origOpen as (...a: unknown[]) => void).apply(this, args);
  } as typeof XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    try {
      inspect(xhrUrls.get(this) ?? '', { [name]: value });
    } catch {
      /* ignore */
    }
    return origSetHeader.call(this, name, value);
  };

  // ---------- playback position (only while subscribed) ----------
  let posSubscribed = false;
  let activeMedia: HTMLMediaElement | null = null;
  const tracked = new WeakSet<HTMLMediaElement>();

  function reportPos(el: HTMLMediaElement) {
    if (!posSubscribed || el !== activeMedia) return;
    post({ type: 'pos', positionMs: el.currentTime * 1000, playing: !el.paused, rate: el.playbackRate || 1 });
  }

  function track(el: HTMLMediaElement) {
    if (tracked.has(el)) return;
    tracked.add(el);
    const onTime = () => {
      if (!el.paused) activeMedia = el;
      reportPos(el);
    };
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('playing', onTime);
    el.addEventListener('seeked', onTime);
    el.addEventListener('pause', () => reportPos(el));
    el.addEventListener('ratechange', () => reportPos(el));
  }

  const origPlay = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    try {
      track(this);
      activeMedia = this;
    } catch {
      /* ignore */
    }
    return origPlay.call(this);
  };

  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window || e.data?.__spl !== CONTENT_TAG) return;
    const msg = e.data as ContentMessage;
    if (msg.type === 'hello') {
      // A (re)started content script missed earlier messages: replay current auth state.
      if (lastSpclient) post({ type: 'spclient', host: lastSpclient });
      if (lastClientToken) post({ type: 'client-token', clientToken: lastClientToken });
      if (lastToken) post({ type: 'auth', token: lastToken });
    } else if (msg.type === 'pos-sub') {
      posSubscribed = msg.on;
      if (posSubscribed && activeMedia) reportPos(activeMedia);
      else if (posSubscribed) post({ type: 'pos-none' });
    }
  });
}
