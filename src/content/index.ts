// Isolated-world entry: wires settings to features.
import { startBridge } from '../lib/bridge';
import { loadSettings, onSettingsChanged, type Settings } from '../lib/settings';
import { applyTheme } from '../features/theme';
import { LyricsFeature } from '../features/lyrics';

const lyrics = new LyricsFeature();

// After an extension reload, the previous copy of this script may still be alive in the tab.
// Tell it to remove its UI (announce first, then listen, so we don't hear ourselves).
document.dispatchEvent(new CustomEvent('spl:takeover'));
document.addEventListener('spl:takeover', () => lyrics.disable(), { once: true });

// Start listening immediately so the first token the page sends is not missed.
startBridge();

function apply(s: Settings) {
  applyTheme(s);
  if (s.lyrics) lyrics.enable(s);
  else lyrics.disable();
}

const settingsP = loadSettings();
// Theme CSS goes in as early as possible to avoid a flash of the default look.
void settingsP.then(applyTheme);

function onReady() {
  void settingsP.then(apply);
  onSettingsChanged(apply);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady, { once: true });
else onReady();
