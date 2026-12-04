export interface StorageAreaLike {
  get(keys?: string | string[] | Record<string, unknown> | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

const memoryFallback = new Map<string, unknown>();

const memoryStorage: StorageAreaLike = {
  async get(keys) {
    if (typeof keys === 'string') {
      return memoryFallback.has(keys) ? { [keys]: memoryFallback.get(keys) } : {};
    }
    if (Array.isArray(keys)) {
      const out: Record<string, unknown> = {};
      for (const k of keys) {
        if (memoryFallback.has(k)) out[k] = memoryFallback.get(k);
      }
      return out;
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of memoryFallback.entries()) {
      out[k] = v;
    }
    return out;
  },
  async set(items) {
    for (const [k, v] of Object.entries(items)) {
      memoryFallback.set(k, v);
    }
  },
  async remove(keys) {
    const arr = Array.isArray(keys) ? keys : [keys];
    for (const k of arr) {
      memoryFallback.delete(k);
    }
  },
};

function getArea(area: 'local' | 'session'): StorageAreaLike {
  const b = (globalThis as { browser?: typeof browser }).browser;
  if (b?.storage) {
    if (area === 'session' && b.storage.session) {
      return b.storage.session as unknown as StorageAreaLike;
    }
    if (b.storage.local) {
      return b.storage.local as unknown as StorageAreaLike;
    }
  }
  return memoryStorage;
}

export async function readStored<T>(
  key: string,
  area: 'local' | 'session' = 'local',
): Promise<T | undefined> {
  const result = await getArea(area).get(key);
  return result[key] as T | undefined;
}

export async function writeStored<T>(
  key: string,
  value: T,
  area: 'local' | 'session' = 'local',
): Promise<void> {
  await getArea(area).set({ [key]: value });
}

export async function removeStored(
  key: string,
  area: 'local' | 'session' = 'local',
): Promise<void> {
  await getArea(area).remove(key);
}

export function clearMemoryFallback(): void {
  memoryFallback.clear();
}
