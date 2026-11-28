import { fileURLToPath } from 'node:url';
import { createCache } from './cache.ts';
import { createClient, type GetJson } from './http.ts';
import { fetchSeason, type Season } from './jolpica.ts';
import { mapDrivers } from './mapping.ts';
import { drivers, sessions } from './openf1.ts';

export const DATA_DIR = fileURLToPath(new URL('../../../data/cache', import.meta.url));

export interface DriverMap {
  year: number;
  sessionKey: number;
  /** OpenF1 car number -> Jolpica driverId. */
  byNumber: Record<number, string>;
  unmatched: string[];
}

export interface SyncOptions {
  currentYear?: number;
  dir?: string;
  jolpica?: GetJson;
  openf1?: GetJson;
  log?: (msg: string) => void;
}

/** Fetch this season + the previous 2. Finished seasons are cached forever; the current one is refreshed. */
export async function syncAll(opts: SyncOptions = {}): Promise<{ seasons: Season[]; maps: DriverMap[] }> {
  const { currentYear = new Date().getUTCFullYear(), dir = DATA_DIR, log = console.log } = opts;
  const jolpica = opts.jolpica ?? createClient({ rps: 3 });
  const openf1 = opts.openf1 ?? createClient({ rps: 3 });
  const cached = createCache(dir);
  const seasons: Season[] = [];
  const maps: DriverMap[] = [];

  for (let year = currentYear - 2; year <= currentYear; year++) {
    const finished = year < currentYear;
    const season = await cached(`jolpica/${year}`, finished, () => fetchSeason(jolpica, year));
    seasons.push(season);
    log(`${year}: ${season.results.length} races with results${finished ? ' (cached permanently)' : ''}`);

    // OpenF1 only adds the car-number mapping check; a failure (e.g. a live session locks anonymous access) is not fatal.
    const map = await cached(`openf1/drivers-${year}`, finished, async (): Promise<DriverMap> => {
      const races = (await sessions(openf1, year)).filter((s) => s.session_name === 'Race' && Date.parse(s.date_end) < Date.now());
      const last = races.at(-1);
      if (!last) return { year, sessionKey: 0, byNumber: {}, unmatched: [] };
      const list = await drivers(openf1, last.session_key);
      const byNumber = mapDrivers(list, season.results.concat(season.qualifying));
      return {
        year,
        sessionKey: last.session_key,
        byNumber,
        unmatched: list.filter((d) => !byNumber[d.driver_number]).map((d) => `#${d.driver_number} ${d.name_acronym}`),
      };
    }).catch((err: unknown): undefined => void log(`${year}: OpenF1 unavailable (${err instanceof Error ? err.message : err})`));
    if (!map) continue;
    maps.push(map);
    log(`${year}: OpenF1 mapped ${Object.keys(map.byNumber).length} drivers${map.unmatched.length ? `, unmatched ${map.unmatched.join(', ')}` : ''}`);
  }
  return { seasons, maps };
}

if (import.meta.main) await syncAll();
