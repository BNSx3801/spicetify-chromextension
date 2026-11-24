// Isolated-world entry: wires settings to features.
import { startBridge } from '../lib/bridge';
import { loadSettings, onSettingsChanged, type Settings } from '../lib/settings';
import { injectStyle } from '../lib/ui';
import { applyTheme } from '../features/theme';
import { LyricsFeature } from '../features/lyrics';
import { SortFeature } from '../features/sort';
import commonCss from './common.css';

// Start listening immediately so the first token the page sends is not missed.
startBridge();

const lyrics = new LyricsFeature();
const sort = new SortFeature();

function apply(s: Settings) {
  applyTheme(s);
  if (s.lyrics) lyrics.enable(s);
  else lyrics.disable();
  if (s.sort) sort.enable(s);
  else sort.disable();
}

const settingsP = loadSettings();
// Theme CSS goes in as early as possible to avoid a flash of the default look.
void settingsP.then(applyTheme);

function onReady() {
  injectStyle('spl-common', commonCss);
  void settingsP.then(apply);
  onSettingsChanged(apply);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onReady, { once: true });
else onReady();
