import { DEFAULTS, loadSettings, saveSettings, type Settings } from '../lib/settings';

const keys = Object.keys(DEFAULTS) as (keyof Settings)[];
const el = (id: string) => document.getElementById(id) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

async function init() {
  const s = await loadSettings();
  for (const k of keys) {
    const input = el(k);
    if (!input) continue;
    if (typeof DEFAULTS[k] === 'boolean') (input as HTMLInputElement).checked = s[k] as boolean;
    else input.value = s[k] as string;
  }
  document.getElementById('save')!.addEventListener('click', async () => {
    const next: Record<string, unknown> = {};
    for (const k of keys) {
      const input = el(k);
      if (!input) continue;
      next[k] = typeof DEFAULTS[k] === 'boolean' ? (input as HTMLInputElement).checked : input.value;
    }
    await saveSettings(next as Partial<Settings>);
    const status = document.getElementById('status')!;
    status.textContent = 'Saved';
    setTimeout(() => (status.textContent = ''), 1500);
  });
}

void init();
