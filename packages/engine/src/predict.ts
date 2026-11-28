import { DEFAULT_PREDICTION, DEFAULT_SCORING, type PredictionConfig, type ScoringConfig } from './config.ts';
import { paceRanks, type PracticePace } from './practice.ts';
import type { SalaryEvent } from './salary.ts';
import { scoreConstructors, scoreDrivers, type DriverWeekend, type WeekendContext } from './scoring.ts';

/** One past race, as the model needs it. Positions are null when the driver had no result. */
export interface PastRace {
  results: { driverId: string; qualifying: number | null; race: number | null; dnf: boolean }[];
}

export interface PredictInput {
  /** The line-up for the weekend being projected. */
  drivers: { driverId: string; constructorId: string }[];
  /** Oldest first. */
  history: PastRace[];
  ctx: WeekendContext;
  sprint: boolean;
  /** Real qualifying positions once qualifying has run; replaces the simulated grid. */
  knownQualifying?: Record<string, number>;
  /** Real sprint finishing positions once the sprint has run. */
  knownSprint?: Record<string, number>;
  /** This weekend's practice pace (seconds); blended into the ratings by `practiceWeight`. */
  practice?: PracticePace;
}

export interface Projection {
  id: string;
  mean: number;
  p10: number;
  p90: number;
  /** Mean points per scoring component. */
  breakdown: Record<string, number>;
}

export interface DriverProjection extends Projection {
  constructorId: string;
  qualiPos: number;
  racePos: number;
  dnfRate: number;
}

/** The JSON the backend publishes and the app reads. */
export interface ProjectionsFile {
  generatedAt: string;
  race: {
    year: number;
    round: number;
    name: string;
    /** Race start (ISO). */
    date: string;
    /** First session that locks teams (sprint qualifying on sprint weekends, else qualifying), ISO. */
    lockdownStart: string;
    /** Race is on a Saturday locally: lockdown lifts 48 h after it instead of 24 h. */
    saturdayRace?: boolean;
    sprint: boolean;
    qualifyingKnown: boolean;
    sprintKnown: boolean;
    /** Practice sessions whose pace went into this projection, e.g. ["Practice 1"]. */
    practiceUsed: string[];
  };
  iterations: number;
  names: Record<string, { code: string; name: string }>;
  /** Salary model replayed over this season's results; shown until the user enters real GridRival salaries. */
  estimatedSalaries: { drivers: Record<string, number>; constructors: Record<string, number> };
  /** This season's finished races (fantasy points), so the app can roll the user's real salaries forward. */
  salaryEvents?: SalaryEvent[];
  drivers: DriverProjection[];
  constructors: Projection[];
}

/** Deterministic PRNG (mulberry32) so a projection run is reproducible. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const uniform = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  return { uniform, normal };
}

/** Decay-weighted mean position, regressed toward mid-grid by `priorRaces` pseudo-races. */
export function rating(positions: (number | null)[], gridSize: number, cfg = DEFAULT_PREDICTION): number {
  let sum = cfg.priorRaces * ((gridSize + 1) / 2);
  let weight = cfg.priorRaces;
  positions.forEach((p, i) => {
    if (p === null) return;
    const w = cfg.decay ** (positions.length - 1 - i);
    sum += w * p;
    weight += w;
  });
  return sum / weight;
}

const quantile = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
const orderBy = (ids: string[], score: Record<string, number>) => [...ids].sort((a, b) => score[a]! - score[b]!);

function summarize(id: string, samples: number[], sums: Record<string, number>): Projection {
  const sorted = [...samples].sort((a, b) => a - b);
  const avg = (x: number) => x / samples.length;
  return {
    id,
    mean: avg(samples.reduce((a, b) => a + b, 0)),
    p10: quantile(sorted, 0.1),
    p90: quantile(sorted, 0.9),
    breakdown: Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, avg(v)])),
  };
}

/** Add every numeric component except the total into running sums. */
function addParts(into: Record<string, number>, from: object) {
  for (const [k, v] of Object.entries(from)) if (typeof v === 'number' && k !== 'total') into[k] = (into[k] ?? 0) + v;
}

/**
 * Monte Carlo weekend: grid = quali rating + noise (or the real grid), race = blend of grid slot and race pace + noise,
 * DNFs drawn from each driver's shrunk recent DNF rate. Every simulated weekend is scored with the real rules.
 */
export function predictWeekend(
  input: PredictInput,
  cfg: PredictionConfig = DEFAULT_PREDICTION,
  scoring: ScoringConfig = DEFAULT_SCORING,
): { drivers: DriverProjection[]; constructors: Projection[] } {
  const { drivers, history, ctx, sprint, knownQualifying, knownSprint, practice } = input;
  const ids = drivers.map((d) => d.driverId);
  const n = ids.length;
  const recent = history.slice(-cfg.dnfWindow);
  const starts = recent.flatMap((r) => r.results.filter((x) => x.race !== null));
  const globalDnf = starts.length ? starts.filter((x) => x.dnf).length / starts.length : 0.1;
  const practiceQ = paceRanks(practice?.quali ?? {});
  const practiceR = paceRanks(practice?.longRun ?? {});
  // Blend this weekend's practice rank into the historical rating, for drivers who set a time.
  const blend = (base: number, rank: number | undefined) =>
    rank === undefined ? base : (1 - cfg.practiceWeight) * base + cfg.practiceWeight * rank;

  const model = Object.fromEntries(
    ids.map((id) => {
      const mine = history.map((r) => r.results.find((x) => x.driverId === id));
      const started = recent.map((r) => r.results.find((x) => x.driverId === id)).filter((x) => x && x.race !== null);
      const dnfs = started.filter((x) => x!.dnf).length;
      return [
        id,
        {
          quali: blend(rating(mine.map((x) => x?.qualifying ?? null), n, cfg), practiceQ[id]),
          // Race pace from finishes only; DNFs are modelled separately.
          race: blend(rating(mine.map((x) => (x && !x.dnf ? x.race : null)), n, cfg), practiceR[id]),
          dnf: (dnfs + cfg.priorRaces * globalDnf) / (started.length + cfg.priorRaces),
        },
      ];
    }),
  );

  const { uniform, normal } = rng(cfg.seed);
  const totals: Record<string, number[]> = Object.fromEntries(ids.map((id) => [id, []]));
  const parts: Record<string, Record<string, number>> = Object.fromEntries(ids.map((id) => [id, {}]));
  const posSum: Record<string, { q: number; r: number }> = Object.fromEntries(ids.map((id) => [id, { q: 0, r: 0 }]));
  const teamIds = [...new Set(drivers.map((d) => d.constructorId))];
  const teamTotals: Record<string, number[]> = Object.fromEntries(teamIds.map((t) => [t, []]));
  const teamParts: Record<string, Record<string, number>> = Object.fromEntries(teamIds.map((t) => [t, {}]));

  for (let it = 0; it < cfg.iterations; it++) {
    const qScore: Record<string, number> = {};
    for (const id of ids) qScore[id] = knownQualifying?.[id] ?? model[id]!.quali + cfg.qualiNoise * normal();
    const gridPos = Object.fromEntries(orderBy(ids, qScore).map((id, i) => [id, i + 1]));
    const paceScore = (id: string) =>
      cfg.gridWeight * gridPos[id]! + (1 - cfg.gridWeight) * model[id]!.race + cfg.raceNoise * normal();

    const rScore: Record<string, number> = {};
    const laps: Record<string, number> = {};
    const out = new Set<string>();
    for (const id of ids) {
      rScore[id] = paceScore(id);
      laps[id] = ctx.raceLaps;
      if (uniform() < model[id]!.dnf) {
        out.add(id);
        laps[id] = Math.floor(uniform() * ctx.raceLaps);
      }
    }
    // Finishers in pace order, then retirements by laps completed (as official classifications do).
    const finishers = orderBy(ids.filter((id) => !out.has(id)), rScore);
    const retired = [...out].sort((a, b) => laps[b]! - laps[a]!);
    const racePos = Object.fromEntries([...finishers, ...retired].map((id, i) => [id, i + 1]));

    // Sprint: its own grid (sprint qualifying = quali rating + fresh noise), a short race with fewer DNFs.
    // shortcut: the real sprint-qualifying grid is not used; only real sprint results replace the simulation.
    const sprintPos: Record<string, number> = {};
    if (sprint && knownSprint) Object.assign(sprintPos, knownSprint);
    else if (sprint) {
      const sqScore: Record<string, number> = {};
      for (const id of ids) sqScore[id] = model[id]!.quali + cfg.qualiNoise * normal();
      const sGrid = Object.fromEntries(orderBy(ids, sqScore).map((id, i) => [id, i + 1]));
      const sScore: Record<string, number> = {};
      const sOut = new Set<string>();
      for (const id of ids) {
        sScore[id] = cfg.gridWeight * sGrid[id]! + (1 - cfg.gridWeight) * model[id]!.race + cfg.raceNoise * normal();
        if (uniform() < model[id]!.dnf * cfg.sprintDnfFactor) sOut.add(id);
      }
      const order = [...orderBy(ids.filter((id) => !sOut.has(id)), sScore), ...sOut];
      order.forEach((id, i) => (sprintPos[id] = i + 1));
    }

    const weekend: DriverWeekend[] = drivers.map((d) => ({
      driverId: d.driverId,
      constructorId: d.constructorId,
      qualifying: { position: gridPos[d.driverId]!, status: 'finished' },
      race: {
        position: racePos[d.driverId]!,
        status: out.has(d.driverId) ? 'dnf' : 'finished',
        lapsCompleted: laps[d.driverId]!,
      },
      // A driver missing from known sprint results did not take part.
      sprint: sprint ? { position: sprintPos[d.driverId] ?? null, status: sprintPos[d.driverId] ? 'finished' : 'dns' } : undefined,
    }));

    for (const b of scoreDrivers(weekend, ctx, scoring)) {
      totals[b.driverId]!.push(b.total);
      addParts(parts[b.driverId]!, b);
      posSum[b.driverId]!.q += gridPos[b.driverId]!;
      posSum[b.driverId]!.r += racePos[b.driverId]!;
    }
    for (const c of scoreConstructors(weekend, scoring)) {
      teamTotals[c.constructorId]!.push(c.total);
      addParts(teamParts[c.constructorId]!, c);
    }
  }

  return {
    drivers: drivers
      .map((d) => ({
        ...summarize(d.driverId, totals[d.driverId]!, parts[d.driverId]!),
        constructorId: d.constructorId,
        qualiPos: posSum[d.driverId]!.q / cfg.iterations,
        racePos: posSum[d.driverId]!.r / cfg.iterations,
        dnfRate: model[d.driverId]!.dnf,
      }))
      .sort((a, b) => b.mean - a.mean),
    constructors: teamIds.map((t) => summarize(t, teamTotals[t]!, teamParts[t]!)).sort((a, b) => b.mean - a.mean),
  };
}
