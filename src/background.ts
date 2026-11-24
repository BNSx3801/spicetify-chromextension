import type { BackgroundRequest } from './lib/protocol';

chrome.action.onClicked.addListener(() => void chrome.runtime.openOptionsPage());

// Content scripts only enter pages loaded after install/reload. Spotify tabs tend to stay open
// for hours, so inject into the ones that are already open.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: 'https://open.spotify.com/*' });
  for (const tab of tabs) {
    if (tab.id == null || tab.discarded) continue;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['page.js'], world: 'MAIN' });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    } catch (e) {
      console.warn('[spicetify-lite] could not inject into tab', tab.id, e);
    }
  }
});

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
