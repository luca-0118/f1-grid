// Usage: npm run project -w @gridrival/data   -> data/projections.json + the app's bundled snapshot
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PREDICTION,
  isSaturdayRace,
  predictWeekend,
  rollingAverageFinish,
  replaySalaries,
  scoreConstructors,
  scoreDrivers,
  type PastRace,
  type PracticePace,
  type PredictInput,
  type PredictionConfig,
  type ProjectionsFile,
  type SalaryEvent,
} from '@gridrival/engine';
import { createClient } from './http.ts';
import type { JEntry, JRace, Season } from './jolpica.ts';
import { fetchPractice } from './practice.ts';
import { createCache } from './cache.ts';
import { DATA_DIR, syncAll } from './sync.ts';
import { buildWeekend, finishHistory, racesBefore, type RaceRef } from './weekend.ts';

/**
 * Estimated GridRival salaries going into the next race: the salary model replayed over this season's fantasy points.
 * shortcut: the first race seeds salaries from rank, not GridRival's real opening prices; real ones replace these.
 */
export function estimateSalaries(seasons: Season[], year: number, beforeRound = Infinity): ProjectionsFile['estimatedSalaries'] {
  const scored = seasonEvents(seasons, year, beforeRound);
  return {
    drivers: replaySalaries(scored.map((s) => s.drivers), 'driver', undefined, scored.map((s) => s.finish)),
    constructors: replaySalaries(scored.map((s) => s.constructors), 'constructor', undefined, scored.map((s) => s.finish)),
  };
}

/** Fantasy points of every finished race of `year` before `beforeRound`: the inputs of GridRival's salary updates. */
export function seasonEvents(seasons: Season[], year: number, beforeRound = Infinity): SalaryEvent[] {
  const season = seasons.find((s) => s.year === year)!;
  return season.results
    .filter((r) => Number(r.round) < beforeRound)
    .map((r) => {
      const { weekend, ctx } = buildWeekend(seasons, { year, round: Number(r.round) });
      return {
        round: Number(r.round),
        name: r.raceName,
        drivers: Object.fromEntries(scoreDrivers(weekend, ctx).map((b) => [b.driverId, b.total])),
        constructors: Object.fromEntries(scoreConstructors(weekend).map((c) => [c.constructorId, c.total])),
        finish: raceFinish(weekend),
      };
    });
}

/**
 * Salary tie-breaks: each driver's race finish, and each constructor's best driver finish (GridRival, Qatar 2026:
 * Racing Bulls, Haas and Alpine all on 106 ranked by their best finishers P9, P11, P13).
 */
function raceFinish(weekend: ReturnType<typeof buildWeekend>['weekend']): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of weekend) {
    const pos = d.race.position ?? weekend.length + 1;
    out[d.driverId] = pos;
    out[d.constructorId] = Math.min(out[d.constructorId] ?? Infinity, pos);
  }
  return out;
}

/** First scheduled race of the latest season without results. */
export function nextRace(seasons: Season[]): RaceRef & { season: Season } {
  const season = [...seasons].sort((a, b) => b.year - a.year)[0]!;
  const done = new Set(season.results.map((r) => r.round));
  const race = season.schedule.find((r) => !done.has(r.round));
  if (!race) throw new Error(`${season.year} season is over; nothing to project`);
  return { year: season.year, round: Number(race.round), season };
}

export interface ProjectOptions {
  /** Race to project; default the next one without results. */
  ref?: RaceRef;
  cfg?: PredictionConfig;
  practice?: { pace: PracticePace; used: string[] };
  /** Ignore that weekend's real qualifying and sprint results (backtests project from before the lockdown). */
  blind?: boolean;
}

export interface PreparedWeekend {
  input: PredictInput;
  race: JRace;
  lineup: JEntry[];
  meta: Omit<ProjectionsFile['race'], 'practiceUsed'>;
}

/** Everything the model needs for one weekend, using only information from before it (unless known sessions ran). */
export function prepareWeekend(seasons: Season[], opts: ProjectOptions = {}): PreparedWeekend {
  const { year, round } = opts.ref ?? nextRace(seasons);
  const season = seasons.find((s) => s.year === year)!;
  const race = season.schedule.find((r) => Number(r.round) === round) ?? season.results.find((r) => Number(r.round) === round)!;
  const before = racesBefore(seasons, { year, round });
  const last = before.at(-1)?.race.Results ?? [];
  if (!last.length) throw new Error('No previous race to take the line-up from');

  // Once qualifying has run, its entry list is the line-up and its order is the real grid.
  // shortcut: before that the line-up is last race's entries, so a driver swap shows only after qualifying.
  const realQuali = season.qualifying.find((r) => Number(r.round) === round)?.QualifyingResults;
  const realSprint = season.sprints.find((r) => Number(r.round) === round)?.SprintResults;
  const quali = opts.blind ? undefined : realQuali;
  const sprintDone = opts.blind ? undefined : realSprint;
  // A backtest knows who actually raced, which is what a user sees in the entry list before the weekend.
  const lineup = quali ?? (opts.blind ? (season.results.find((r) => Number(r.round) === round)?.Results ?? realQuali ?? last) : last);
  const drivers = lineup.map((e) => ({ driverId: e.Driver.driverId, constructorId: e.Constructor.constructorId }));

  const history: PastRace[] = before.map(({ year: y, race: r }) => ({
    results: buildWeekend(seasons, { year: y, round: Number(r.round) }).weekend.map((d) => ({
      driverId: d.driverId,
      qualifying: d.qualifying.position,
      race: d.race.status === 'dns' || d.race.status === 'dsq' ? null : d.race.position,
      dnf: d.race.status === 'dnf',
    })),
  }));

  // Distance: winner's laps the last time we raced at this circuit, else the last race's.
  const sameCircuit = before.filter((b) => b.race.Circuit.circuitId === race.Circuit.circuitId).at(-1)?.race.Results;
  const raceLaps = Number((sameCircuit ?? last).find((e) => e.position === '1')?.laps ?? 0);
  const averageFinish = rollingAverageFinish(finishHistory(seasons, { year, round }, drivers.map((d) => d.driverId)));
  const iso = (s?: { date: string; time?: string }) => (s ? `${s.date}T${s.time ?? '00:00:00Z'}` : undefined);
  const sprint = !!race.Sprint || !!realSprint;

  return {
    race,
    lineup,
    input: {
      drivers,
      history,
      ctx: { raceLaps, averageFinish },
      sprint,
      knownQualifying: quali && Object.fromEntries(quali.map((e) => [e.Driver.driverId, Number(e.position)])),
      knownSprint: sprintDone && Object.fromEntries(sprintDone.map((e) => [e.Driver.driverId, Number(e.position)])),
      practice: opts.practice?.pace,
    },
    meta: {
      year,
      round,
      name: race.raceName,
      date: iso(race)!,
      lockdownStart: iso(race.SprintQualifying) ?? iso(race.Qualifying) ?? iso(race)!,
      saturdayRace: isSaturdayRace(new Date(iso(race)!), Number(race.Circuit.Location?.long ?? 0)),
      sprint,
      qualifyingKnown: !!quali,
      sprintKnown: !!sprintDone,
    },
  };
}

export function buildProjections(seasons: Season[], opts: ProjectOptions = {}): ProjectionsFile {
  const cfg = opts.cfg ?? DEFAULT_PREDICTION;
  const { input, lineup, meta } = prepareWeekend(seasons, opts);
  const out = predictWeekend(input, cfg);

  const names: ProjectionsFile['names'] = {};
  for (const e of lineup) {
    names[e.Driver.driverId] = { code: e.Driver.code ?? e.Driver.familyName.slice(0, 3).toUpperCase(), name: `${e.Driver.givenName} ${e.Driver.familyName}` };
    names[e.Constructor.constructorId] = { code: e.Constructor.name.slice(0, 3).toUpperCase(), name: e.Constructor.name };
  }

  return {
    generatedAt: new Date().toISOString(),
    race: { ...meta, practiceUsed: opts.practice?.used ?? [] },
    iterations: cfg.iterations,
    names,
    estimatedSalaries: estimateSalaries(seasons, meta.year, meta.round),
    salaryEvents: seasonEvents(seasons, meta.year, meta.round),
    ...out,
  };
}

const OUTPUTS = ['../../../data/projections.json', '../../../apps/mobile/src/data/projections.json'].map((p) =>
  fileURLToPath(new URL(p, import.meta.url)),
);

if (import.meta.main) {
  const { seasons } = await syncAll();
  const next = nextRace(seasons);
  const race = next.season.schedule.find((r) => Number(r.round) === next.round)!;
  // Practice is a bonus: if OpenF1 is down or locked (live session), use the last saved pace, else none.
  const practice = await createCache(DATA_DIR)(`openf1/practice-${next.year}-${next.round}`, false, () =>
    fetchPractice(createClient({ rps: 3 }), next.season, new Date(`${race.date}T${race.time ?? '00:00:00Z'}`)),
  ).catch((err: unknown) => void console.warn(`practice unavailable: ${err instanceof Error ? err.message : err}`));
  const file = buildProjections(seasons, { practice: practice ?? undefined });
  const round = (x: number) => Math.round(x * 10) / 10;
  const json = JSON.stringify(file, (_, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v), 1);
  for (const path of OUTPUTS) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, json);
  }
  console.log(`\n${file.race.year} ${file.race.name} (round ${file.race.round})${file.race.qualifyingKnown ? ', real grid' : ''}, practice: ${file.race.practiceUsed.join(', ') || 'none'}`);
  console.table(file.drivers.map((d) => ({ driver: file.names[d.id]!.code, team: d.constructorId, mean: round(d.mean), p10: d.p10, p90: d.p90, Q: round(d.qualiPos), R: round(d.racePos), dnf: round(d.dnfRate) })));
  console.table(file.constructors.map((c) => ({ team: c.id, mean: round(c.mean), p10: c.p10, p90: c.p90 })));
}
