export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  el.append(...children);
  return el;
}

let toastEl: HTMLElement | null = null;
let toastTimer: number | undefined;

/** Shows a small toast. Pass `sticky` to keep it until replaced. Returns the element for adding links. */
export function toast(message: string, opts: { sticky?: boolean; error?: boolean } = {}): HTMLElement {
  if (!toastEl || !toastEl.isConnected) {
    toastEl = h('div', { class: 'spl-toast' });
    document.body.append(toastEl);
  }
  toastEl.textContent = message;
  toastEl.classList.toggle('spl-toast--error', !!opts.error);
  toastEl.classList.add('spl-toast--show');
  clearTimeout(toastTimer);
  if (!opts.sticky) toastTimer = window.setTimeout(() => toastEl?.classList.remove('spl-toast--show'), 4000);
  return toastEl;
}

export function hideToast(delayMs = 0) {
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl?.classList.remove('spl-toast--show'), delayMs);
}

export function injectStyle(id: string, css: string): HTMLStyleElement {
  let el = document.getElementById(id) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = id;
    (document.head ?? document.documentElement).append(el);
  }
  if (el.textContent !== css) el.textContent = css;
  return el;
}

export function removeStyle(id: string) {
  document.getElementById(id)?.remove();
}

/** Waits until `sel` matches, observing only `root`. Resolves null on timeout or abort. */
export function waitFor(sel: string, opts: { root?: ParentNode; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<HTMLElement | null> {
  const root = opts.root ?? document;
  const found = root.querySelector<HTMLElement>(sel);
  if (found) return Promise.resolve(found);
  return new Promise((resolve) => {
    let raf = 0;
    const done = (v: HTMLElement | null) => {
      obs.disconnect();
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      resolve(v);
    };
    const obs = new MutationObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = root.querySelector<HTMLElement>(sel);
        if (el) done(el);
      });
    });
    obs.observe(root instanceof Document ? root.documentElement : (root as Node), { childList: true, subtree: true });
    const timer = setTimeout(() => done(null), opts.timeoutMs ?? 15000);
    opts.signal?.addEventListener('abort', () => done(null));
  });
}
