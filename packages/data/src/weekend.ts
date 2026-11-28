import { rollingAverageFinish, type DriverWeekend, type SessionResult, type SessionStatus, type WeekendContext } from '@gridrival/engine';
import type { JEntry, JRace, Season } from './jolpica.ts';

/** Jolpica positionText: number = classified, R retired, D/E disqualified/excluded, W withdrawn, N/F not classified. */
export function entryStatus(e: JEntry): SessionStatus {
  const t = e.positionText ?? e.position;
  if (t === 'D' || t === 'E') return 'dsq';
  if (t === 'W' || e.status === 'Did not start') return 'dns';
  if (t === 'R' || t === 'N' || t === 'F') return 'dnf';
  return 'finished';
}

const result = (e: JEntry | undefined): SessionResult =>
  // Missing from the session list = did not take part.
  e ? { position: Number(e.position), status: entryStatus(e) } : { position: null, status: 'dns' };

/** No qualifying result: no qualifying points, but placed at the back (grid slot, or last for a pit-lane start). */
const missedQualifying = (raceEntry: JEntry, fieldSize: number): SessionResult => ({
  position: Number(raceEntry.grid) > 0 ? Number(raceEntry.grid) : fieldSize,
  status: 'dns',
});

export interface RaceRef {
  year: number;
  round: number;
}

/** Engine input for one race weekend, plus the 8-race average-finish ranks going into it (across seasons). */
export function buildWeekend(seasons: Season[], ref: RaceRef): { weekend: DriverWeekend[]; ctx: WeekendContext; raceName: string } {
  const season = seasons.find((s) => s.year === ref.year);
  const race = season?.results.find((r) => Number(r.round) === ref.round);
  if (!season || !race?.Results?.length) throw new Error(`No results for ${ref.year} round ${ref.round}`);
  const quali = season.qualifying.find((r) => r.round === race.round)?.QualifyingResults ?? [];
  const sprint = season.sprints.find((r) => r.round === race.round)?.SprintResults;

  const weekend: DriverWeekend[] = race.Results.map((e) => {
    const id = e.Driver.driverId;
    return {
      driverId: id,
      constructorId: e.Constructor.constructorId,
      qualifying: ((q) => (q ? result(q) : missedQualifying(e, race.Results!.length)))(quali.find((q) => q.Driver.driverId === id)),
      race: { ...result(e), lapsCompleted: Number(e.laps ?? 0) },
      sprint: sprint ? result(sprint.find((s) => s.Driver.driverId === id)) : undefined,
    };
  });

  // Scheduled distance = laps of the winner (a red-flag shortened race is then the official distance).
  const raceLaps = Number(race.Results.find((e) => e.position === '1')?.laps ?? 0);
  const averageFinish = rollingAverageFinish(finishHistory(seasons, ref, weekend.map((d) => d.driverId)));
  return { weekend, ctx: { raceLaps, averageFinish }, raceName: `${ref.year} ${race.raceName}` };
}

/** Races before `ref`, oldest first, across seasons. */
export function racesBefore(seasons: Season[], ref: RaceRef): { year: number; race: JRace }[] {
  return [...seasons]
    .sort((a, b) => a.year - b.year)
    .flatMap((s) => s.results.map((race) => ({ year: s.year, race })))
    .filter(({ year, race }) => year < ref.year || (year === ref.year && Number(race.round) < ref.round));
}

/** Race finishes before `ref`, oldest first, for the given drivers only. */
export function finishHistory(seasons: Season[], ref: RaceRef, driverIds: string[]): Record<string, number[]> {
  const ids = new Set(driverIds);
  const history: Record<string, number[]> = {};
  for (const { race } of racesBefore(seasons, ref))
    for (const e of race.Results ?? []) if (ids.has(e.Driver.driverId)) (history[e.Driver.driverId] ??= []).push(Number(e.position));
  return history;
}
