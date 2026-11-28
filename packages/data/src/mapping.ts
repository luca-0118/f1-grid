import type { JRace } from './jolpica.ts';
import type { ODriver } from './openf1.ts';

/**
 * Map OpenF1 drivers to Jolpica driverIds by the car number they raced with that season (numbers change between
 * seasons, e.g. #1 for the champion), falling back to the 3-letter code. Unmatched drivers are left out.
 */
export function mapDrivers(openf1: ODriver[], seasonRaces: JRace[]): Record<number, string> {
  const byNumber = new Map<string, string>();
  const byCode = new Map<string, string>();
  for (const race of seasonRaces)
    for (const e of [...(race.QualifyingResults ?? []), ...(race.Results ?? []), ...(race.SprintResults ?? [])]) {
      byNumber.set(e.number, e.Driver.driverId);
      if (e.Driver.code) byCode.set(e.Driver.code, e.Driver.driverId);
    }
  const out: Record<number, string> = {};
  for (const d of openf1) {
    const id = byNumber.get(String(d.driver_number)) ?? byCode.get(d.name_acronym);
    if (id) out[d.driver_number] = id;
  }
  return out;
}
