import type { Settings } from '../../lib/settings';
import { injectStyle, removeStyle } from '../../lib/ui';
import { pickScheme, schemeToCss } from './colorIni';
import baseCss from './base.css';
import lowPowerCss from './lowpower.css';

export function applyTheme(s: Settings) {
  if (!s.theme) {
    ['spl-theme-base', 'spl-theme-colors', 'spl-theme-user'].forEach(removeStyle);
  } else {
    injectStyle('spl-theme-base', baseCss);
    const scheme = s.colorIni.trim() ? pickScheme(s.colorIni, s.colorScheme.trim()) : null;
    if (scheme) injectStyle('spl-theme-colors', schemeToCss(scheme));
    else removeStyle('spl-theme-colors');
    if (s.userCss.trim()) injectStyle('spl-theme-user', s.userCss);
    else removeStyle('spl-theme-user');
  }
  // Low-power applies independently of the theme toggle.
  if (s.lowPower) injectStyle('spl-lowpower', lowPowerCss);
  else removeStyle('spl-lowpower');

  // Keep our styles last in <head> so they win over Spotify's lazily added sheets.
  const head = document.head;
  if (head) for (const id of ['spl-theme-base', 'spl-theme-colors', 'spl-theme-user', 'spl-lowpower']) {
    const el = document.getElementById(id);
    if (el && el !== head.lastElementChild) head.append(el);
  }
}
