import { DEFAULT_SCORING, type LinearTable, type ScoringConfig } from './config.ts';

/** How a driver's session ended. DNF drivers still have a classified position. */
export type SessionStatus = 'finished' | 'dnf' | 'dns' | 'dsq';

export interface SessionResult {
  /** Classified position (1 = winner). null when not classified at all. */
  position: number | null;
  status: SessionStatus;
}

export interface DriverWeekend {
  driverId: string;
  constructorId: string;
  /** Qualifying position; null for a non-qualifier. */
  qualifying: SessionResult;
  race: SessionResult & { lapsCompleted: number };
  sprint?: SessionResult;
}

export interface WeekendContext {
  /** Scheduled race distance in laps. */
  raceLaps: number;
  /** Each driver's 8-race average finish going into the race, rounded up. Drivers with no history are absent. */
  averageFinish: Record<string, number>;
}

export interface DriverBreakdown {
  driverId: string;
  qualifying: number;
  race: number;
  sprint: number;
  overtake: number;
  improvement: number;
  teammate: number;
  completion: number;
  total: number;
}

export interface ConstructorBreakdown {
  constructorId: string;
  qualifying: number;
  race: number;
  sprint: number;
  total: number;
}

export function linearPoints(table: LinearTable, position: number): number {
  return Math.max(0, table.p1 - table.perPlace * (position - 1));
}

/** Points for a session result; DSQ, DNS and unclassified score 0. */
function sessionPoints(table: LinearTable, result: SessionResult | undefined): number {
  if (!result || result.position === null || result.status === 'dsq' || result.status === 'dns') return 0;
  return linearPoints(table, result.position);
}

export function overtakePoints(qualiPos: number | null, racePos: number, cfg = DEFAULT_SCORING): number {
  if (qualiPos === null) return 0;
  return Math.max(0, qualiPos - racePos) * cfg.driver.overtakePerPosition;
}

export function improvementPoints(averageFinish: number | undefined, racePos: number, cfg = DEFAULT_SCORING): number {
  if (averageFinish === undefined) return 0;
  const gained = averageFinish - racePos;
  if (gained <= 0) return 0;
  const table = cfg.driver.improvement;
  return table[Math.min(gained, table.length - 1)]!;
}

export function teammatePoints(margin: number, cfg = DEFAULT_SCORING): number {
  if (margin <= 0) return 0;
  return cfg.driver.teammate.find((band) => margin >= band.minMargin)?.points ?? 0;
}

export function completionPoints(lapsCompleted: number, raceLaps: number, cfg = DEFAULT_SCORING): number {
  const { completionThresholds, completionPoints: each } = cfg.driver;
  return completionThresholds.filter((f) => lapsCompleted >= Math.floor(raceLaps * f)).length * each;
}

/** A driver's race counts for race-derived points only if they started and were not disqualified. */
function raceCounts(d: DriverWeekend): d is DriverWeekend & { race: { position: number } } {
  return d.race.position !== null && d.race.status !== 'dns' && d.race.status !== 'dsq';
}

/**
 * Qualifying place that overtakes count from. A driver without a qualifying time (DNS) scores no qualifying points
 * but still overtakes from their official place at the back (GridRival scored Verstappen, Australia 2026, from 20th).
 */
function qualiPosition(d: DriverWeekend): number | null {
  const q = d.qualifying;
  return q.position === null || q.status === 'dsq' ? null : q.position;
}

/** Score every driver in one weekend. Teammates are found via constructorId. */
export function scoreDrivers(
  weekend: DriverWeekend[],
  ctx: WeekendContext,
  cfg: ScoringConfig = DEFAULT_SCORING,
): DriverBreakdown[] {
  return weekend.map((d) => {
    const qualifying = sessionPoints(cfg.driver.qualifying, d.qualifying);
    const sprint = sessionPoints(cfg.driver.sprint, d.sprint);
    let race = 0;
    let overtake = 0;
    let improvement = 0;
    let teammate = 0;
    let completion = 0;

    if (raceCounts(d)) {
      const pos = d.race.position;
      race = linearPoints(cfg.driver.race, pos);
      overtake = overtakePoints(qualiPosition(d), pos, cfg);
      improvement = improvementPoints(ctx.averageFinish[d.driverId], pos, cfg);
      completion = completionPoints(d.race.lapsCompleted, ctx.raceLaps, cfg);

      // Margin to the best-placed teammate, using the official finishing order (DNS/DSQ are placed at the back
      // there); a teammate with no position at all counts as behind everyone.
      const mates = weekend.filter((o) => o.constructorId === d.constructorId && o.driverId !== d.driverId);
      if (mates.length > 0) {
        const bestMate = Math.min(...mates.map((m) => m.race.position ?? weekend.length + 1));
        teammate = teammatePoints(bestMate - pos, cfg);
      }
    }

    const total = qualifying + race + sprint + overtake + improvement + teammate + completion;
    return { driverId: d.driverId, qualifying, race, sprint, overtake, improvement, teammate, completion, total };
  });
}

/** Constructor points = sum over its cars of the constructor qualifying/race (and optional sprint) tables. */
export function scoreConstructors(weekend: DriverWeekend[], cfg: ScoringConfig = DEFAULT_SCORING): ConstructorBreakdown[] {
  const byTeam = new Map<string, ConstructorBreakdown>();
  for (const d of weekend) {
    const c = byTeam.get(d.constructorId) ?? { constructorId: d.constructorId, qualifying: 0, race: 0, sprint: 0, total: 0 };
    c.qualifying += sessionPoints(cfg.constructor.qualifying, d.qualifying);
    c.race += sessionPoints(cfg.constructor.race, d.race);
    if (cfg.constructor.sprintEnabled) c.sprint += sessionPoints(cfg.constructor.sprint, d.sprint);
    c.total = c.qualifying + c.race + c.sprint;
    byTeam.set(d.constructorId, c);
  }
  return [...byTeam.values()];
}

/**
 * Each driver's own average finish over their last `window` races, rounded UP (GridRival: 2.5 -> 3, so finishing
 * 2nd or better earns improvement points). Drivers with no races are absent.
 * shortcut: GridRival backfills a new season with its "season start ranking"; we use the previous season's races
 * instead (identical from race 9 on). Upgrade if the season start ranking becomes available.
 */
export function rollingAverageFinish(history: Record<string, number[]>, window = 8): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, positions] of Object.entries(history)) {
    if (!positions.length) continue;
    const last = positions.slice(-window);
    // Round to 1e-9 first so 2.0000000001 float noise can't push an exact average up a place.
    out[id] = Math.ceil(Math.round((last.reduce((a, b) => a + b, 0) / last.length) * 1e9) / 1e9);
  }
  return out;
}

export interface Team {
  drivers: string[];
  constructorId: string;
  talentDriverId?: string;
}

/**
 * Team score for one weekend. The talent driver (salary <= £18M, full roster only) scores double.
 * Throws on an invalid talent pick so the optimizer can never produce one silently.
 */
export function teamPoints(
  team: Team,
  driverPoints: Record<string, number>,
  constructorPoints: Record<string, number>,
  salaries: Record<string, number>,
  cfg: ScoringConfig = DEFAULT_SCORING,
  rosterSize = 5,
): number {
  const { talentDriverId } = team;
  if (talentDriverId !== undefined) {
    if (!team.drivers.includes(talentDriverId)) throw new Error(`Talent driver ${talentDriverId} is not in the team`);
    if (team.drivers.length !== rosterSize) throw new Error('Talent driver needs a full roster');
    const salary = salaries[talentDriverId];
    if (salary === undefined || salary > cfg.talent.maxSalary)
      throw new Error(`Talent driver ${talentDriverId} salary ${salary} exceeds £${cfg.talent.maxSalary}M`);
  }
  const drivers = team.drivers.reduce(
    (sum, id) => sum + (driverPoints[id] ?? 0) * (id === talentDriverId ? cfg.talent.multiplier : 1),
    0,
  );
  return drivers + (constructorPoints[team.constructorId] ?? 0);
}
