import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * JSON-file cache (the store GitHub Actions publishes). `permanent` entries (finished seasons) are fetched once;
 * others are refetched every run. When a fetch fails, the last good copy is used if there is one (APIs go down,
 * and OpenF1 refuses anonymous access while a live session runs).
 */
export function createCache(dir: string, log: (msg: string) => void = console.warn) {
  return async function cached<T>(key: string, permanent: boolean, load: () => Promise<T>): Promise<T> {
    const file = join(dir, `${key}.json`);
    const stored = async () => JSON.parse(await readFile(file, 'utf8')) as T;
    if (permanent) {
      try {
        return await stored();
      } catch {
        // missing or unreadable: fetch below
      }
    }
    let value: T;
    try {
      value = await load();
    } catch (err) {
      const previous = await stored().catch(() => undefined);
      if (previous === undefined) throw err;
      log(`${key}: fetch failed (${err instanceof Error ? err.message : err}); using the last saved copy`);
      return previous;
    }
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(value, null, 1));
    return value;
  };
}

export type Cached = ReturnType<typeof createCache>;
