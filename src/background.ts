import type { BackgroundRequest } from './lib/protocol';

chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());

// LRCLIB is fetched here (host permission) so the page's CSP never gets in the way.
chrome.runtime.onMessage.addListener((msg: BackgroundRequest, sender, sendResponse) => {
  if (msg?.type !== 'lrclib' || !sender.tab) return;
  const endpoint = msg.endpoint === 'search' ? 'search' : 'get';
  const url = `https://lrclib.net/api/${endpoint}?${new URLSearchParams(msg.params)}`;
  fetch(url, { headers: { 'Lrclib-Client': 'spicetify-lite-web (personal)' } })
    .then(async (r) => sendResponse(r.ok ? { ok: true, data: await r.json() } : { ok: false, status: r.status }))
    .catch(() => sendResponse({ ok: false }));
  return true; // async response
});
