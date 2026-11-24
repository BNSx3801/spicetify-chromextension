export const PAGE_TAG = 'spl-page';
export const CONTENT_TAG = 'spl-content';

export type PageMessage =
  | { type: 'auth'; token: string }
  | { type: 'client-token'; clientToken: string }
  | { type: 'spclient'; host: string }
  | { type: 'route'; path: string }
  | { type: 'pos'; positionMs: number; playing: boolean; rate: number }
  | { type: 'pos-none' };

export type ContentMessage =
  | { type: 'pos-sub'; on: boolean }
  | { type: 'navigate'; path: string };

export type BackgroundRequest = { type: 'lrclib'; params: Record<string, string> };
