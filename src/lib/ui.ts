import { $ } from './selectors';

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

/** Waits until one of `sels` matches, observing only `root`. Resolves null on timeout or abort. */
export function waitFor(sels: readonly string[], opts: { root?: ParentNode; timeoutMs?: number; signal?: AbortSignal } = {}): Promise<HTMLElement | null> {
  const root = opts.root ?? document;
  const found = $(sels, root);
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
        const el = $(sels, root);
        if (el) done(el);
      });
    });
    obs.observe(root instanceof Document ? root.documentElement : (root as Node), { childList: true, subtree: true });
    const timer = setTimeout(() => done(null), opts.timeoutMs ?? 15000);
    opts.signal?.addEventListener('abort', () => done(null));
  });
}
