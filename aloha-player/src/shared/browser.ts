/**
 * Thin, promise-based wrapper around the Firefox `browser.*` namespace.
 * Written by hand (no polyfill dependency) so the bundle stays small and the
 * build works in both content scripts and extension pages.
 */

interface EventLike<T extends (...args: never[]) => void> {
  addListener: (callback: T) => void;
  removeListener: (callback: T) => void;
  hasListener?: (callback: T) => boolean;
}

interface RuntimeApi {
  id?: string;
  lastError?: { message?: string };
  sendMessage: (message: unknown) => Promise<unknown>;
  getURL: (path: string) => string;
  openOptionsPage?: () => Promise<void>;
  onMessage: EventLike<(message: unknown, sender: unknown, sendResponse: unknown) => unknown>;
  onInstalled: EventLike<(details: { reason: string }) => void>;
  onStartup: EventLike<() => void>;
}

interface StorageArea {
  get: (keys?: string | string[] | null) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (keys: string | string[]) => Promise<void>;
}

interface TabsApi {
  query: (info: { active?: boolean; currentWindow?: boolean }) => Promise<
    Array<{ id?: number; url?: string; title?: string }>
  >;
  sendMessage: (tabId: number, message: unknown) => Promise<unknown>;
  update: (tabId: number, props: { url?: string; active?: boolean }) => Promise<unknown>;
  create: (props: { url?: string; active?: boolean }) => Promise<unknown>;
  onUpdated: EventLike<(tabId: number, info: { status?: string }, tab: unknown) => void>;
  onRemoved: EventLike<(tabId: number) => void>;
}

interface DownloadsApi {
  download: (options: {
    url: string;
    filename?: string;
    saveAs?: boolean;
    conflictAction?: 'uniquify' | 'overwrite' | 'prompt';
  }) => Promise<number>;
  cancel: (id: number) => Promise<void>;
  open?: (id: number) => Promise<void>;
  show?: (id: number) => Promise<void>;
  onChanged: EventLike<(delta: Record<string, unknown>) => void>;
}

interface MenusApi {
  create: (props: Record<string, unknown>) => string | number;
  removeAll: () => Promise<void>;
  onClicked: EventLike<(info: Record<string, unknown>, tab?: { id?: number }) => void>;
}

interface CommandsApi {
  onCommand: EventLike<(command: string) => void>;
}

interface StorageChangeEvent {
  addListener: (
    callback: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
  ) => void;
  removeListener: (
    callback: (changes: Record<string, { newValue?: unknown }>, area: string) => void,
  ) => void;
}

interface BrowserApi {
  runtime: RuntimeApi;
  storage: { local: StorageArea; session?: StorageArea; onChanged: StorageChangeEvent };
  tabs: TabsApi;
  downloads: DownloadsApi;
  menus?: MenusApi;
  commands?: CommandsApi;
}

declare const browser: BrowserApi | undefined;
declare const chrome: BrowserApi | undefined;

function resolveApi(): BrowserApi {
  const api = typeof browser !== 'undefined' ? browser : typeof chrome !== 'undefined' ? chrome : undefined;
  if (!api) {
    throw new Error('Aloha Player: no WebExtensions API available in this context.');
  }
  return api;
}

export const ext = resolveApi();

/** Detects the Firefox-for-Android / Fenix platform at runtime. */
export function isAndroidPlatform(): boolean {
  try {
    if (ext.runtime.id && /android/i.test(navigator.userAgent)) return true;
    const platform = (navigator as Navigator & { userAgentData?: { platform?: string } })
      .userAgentData?.platform;
    return /android/i.test(platform ?? '');
  } catch {
    return false;
  }
}

export function isExtensionPage(): boolean {
  try {
    return /^(moz|chrome)-extension:/.test(location.protocol);
  } catch {
    return false;
  }
}
