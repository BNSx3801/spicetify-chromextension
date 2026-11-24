# Spicetify Lite (Web)

A lightweight Chrome extension for the **Spotify Web Player** (open.spotify.com) that replaces the
parts of a Spicetify setup that matter to me, without patching the desktop app:

| Desktop Spicetify | Here |
| --- | --- |
| Theme (`color.ini` / `user.css`) | Paste them in the options page; colors are mapped onto the web player's design tokens |
| Spicy Lyrics | lyrics button (speech-bubble icon, right side of the player bar) or **⌥ Option + L** (Alt + L on Windows/Linux): line-synced lyrics from Spotify, falling back to LRCLIB |
| Sort-Play | Not yet (see Limits) |

## Why it is cheaper
- No per-frame work: lyrics wake up only when the next line starts (one `setTimeout`), and only while the panel is open and the tab is visible.
- Animations are transform/opacity only. The default lyrics background is a solid color sampled once from the cover art.
- **Low-power mode** also strips `backdrop-filter` blur site-wide and hides Spotify Canvas videos.

## Before you build: check what was actually heating your Mac
Spicy Lyrics' animated, blurred background is a likely culprit. If you reinstall Spicetify on desktop,
compare *Spotify Helper (GPU/Renderer)* CPU in Activity Monitor with Spicy Lyrics open vs disabled
(`spicetify config extensions spicy-lyrics.js-` then `spicetify apply`). Either way, in Chrome you can watch this extension's cost in
**Chrome menu → More tools → Task manager** (row: `Tab: Spotify`).

## Install
```bash
npm install
npm run build        # or: npm run watch  (rebuilds on save)
```
1. Open `chrome://extensions`, enable **Developer mode**.
2. **Load unpacked** → select the `dist/` folder.
3. Open https://open.spotify.com (reload it if it was already open).
4. Click the extension's toolbar icon to open settings.

After `npm run build`, hit the reload icon on the extension card, then reload the Spotify tab.

## How it works
- `src/page/main.ts` runs in the page (MAIN world). It *observes* the web player's own requests to pick up
  its short-lived access token (never stored) and, only while lyrics are open, reports playback position
  from the media element.
- `src/content/` + `src/features/*` run in the extension's isolated world. Track info (title, artist, cover,
  duration) is read from the player bar; lyrics come from Spotify's internal `color-lyrics` endpoint with that token.
- `src/background.ts` fetches LRCLIB lyrics.

## When Spotify changes its markup
All DOM hooks live in **`src/lib/selectors.ts`**. If a button stops appearing, inspect the web player
with DevTools, update the selector there, rebuild. If the lyrics button can't find the player bar it
falls back to a floating button in the bottom right corner.

## Limits
- **No playlist sorting yet.** Tested 2026-11-24: the public Web API (`api.spotify.com/v1`) answers every call
  made with the web player's token with `429` and a retry window that keeps resetting, so Sort-Play-style
  features would need either your own Spotify developer app (OAuth) or Spotify's internal playlist endpoints.
- Lyrics are line-synced, not word-by-word.
- Uses the web player's internal token and the internal `color-lyrics` endpoint. **For personal use only**; don't publish it.
