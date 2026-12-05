import { DEFAULT_SALARY, type SalaryConfig } from './config.ts';

export type ElementKind = 'driver' | 'constructor';

/**
 * Rank by fantasy points, highest first. A points tie is broken by `tiebreak` (lower wins: the race finish), as
 * GridRival did at Las Vegas 2026 (Bortoleto P12 ranked ahead of Lawson P14 on 114 points each). Still-equal
 * elements share the better rank (1, 2, 2, 4).
 */
export function rankByPoints(points: Record<string, number>, tiebreak: Record<string, number> = {}): Record<string, number> {
  const tb = (id: string) => tiebreak[id] ?? Infinity;
  const sorted = Object.entries(points).sort((a, b) => b[1] - a[1] || tb(a[0]) - tb(b[0]));
  const ranks: Record<string, number> = {};
  sorted.forEach(([id, pts], i) => {
    const prev = sorted[i - 1];
    ranks[id] = prev && pts === prev[1] && tb(id) === tb(prev[0]) ? ranks[prev[0]]! : i + 1;
  });
  return ranks;
}

/** Default salary for a rank; ranks beyond the table use its last value. */
export function defaultSalary(rank: number, kind: ElementKind, cfg: SalaryConfig = DEFAULT_SALARY): number {
  const table = kind === 'driver' ? cfg.driverDefaults : cfg.constructorDefaults;
  return table[Math.min(rank, table.length) - 1]!;
}

/**
 * GridRival salary change after one event: (default[rank] − current) / 4, rounded toward zero to £0.1M,
 * clamped to ±£2M (drivers) / ±£3M (constructors). No minimum step: a £0.2M difference gives 0 (Qatar 2026:
 * Colapinto and Sainz unchanged).
 */
export function salaryChange(current: number, rank: number, kind: ElementKind, cfg: SalaryConfig = DEFAULT_SALARY): number {
  // Integer steps (tenths of £1M) so 0.1 + 0.2 style float drift can't flip a rounding.
  const toSteps = (x: number) => Math.round(x / cfg.step);
  const diff = toSteps(defaultSalary(rank, kind, cfg)) - toSteps(current);
  const max = toSteps(kind === 'driver' ? cfg.driverMaxChange : cfg.constructorMaxChange);
  const steps = Math.max(-max, Math.min(max, Math.trunc(diff / cfg.divisor))) || 0; // no -0
  return round1(steps * cfg.step);
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** Apply one event's salary changes to everyone who scored in it. */
export function applyEvent(
  salaries: Record<string, number>,
  points: Record<string, number>,
  kind: ElementKind,
  cfg: SalaryConfig = DEFAULT_SALARY,
  tiebreak: Record<string, number> = {},
): Record<string, number> {
  const ranks = rankByPoints(points, tiebreak);
  const next = { ...salaries };
  for (const [id, rank] of Object.entries(ranks)) {
    const current = salaries[id];
    next[id] = current === undefined ? defaultSalary(rank, kind, cfg) : round1(current + salaryChange(current, rank, kind, cfg));
  }
  return next;
}

/**
 * Estimated salaries going into the next race: each element starts at the default salary for its rank in the
 * first event it appears in, then the salary model is applied after every later event.
 */
export function replaySalaries(
  events: Record<string, number>[],
  kind: ElementKind,
  cfg: SalaryConfig = DEFAULT_SALARY,
  /** Per event, the tie-break for equal points (race finish position). */
  tiebreaks: Record<string, number>[] = [],
): Record<string, number> {
  return events.reduce<Record<string, number>>((salaries, points, i) => applyEvent(salaries, points, kind, cfg, tiebreaks[i]), {});
}

/** One finished race's fantasy points, as published for salary updates. */
export interface SalaryEvent {
  round: number;
  name?: string;
  drivers: Record<string, number>;
  constructors: Record<string, number>;
  /** Tie-break for equal points: race finish per driver, best driver finish per constructor. */
  finish: Record<string, number>;
}

/**
 * Bring known (real, user-entered) salaries forward through races that ran since they were entered, with
 * GridRival's salary formula. Only the given elements are returned; nobody is invented.
 */
export function rollForward(
  salaries: Record<string, number>,
  events: SalaryEvent[],
  cfg: SalaryConfig = DEFAULT_SALARY,
): Record<string, number> {
  let out = { ...salaries };
  for (const e of events) {
    const drivers = applyEvent(out, e.drivers, 'driver', cfg, e.finish);
    // applyEvent echoes every input salary, so take only the constructors from the constructor pass.
    const constructors = pick(applyEvent(out, e.constructors, 'constructor', cfg, e.finish), e.constructors);
    out = pick({ ...drivers, ...constructors }, salaries);
  }
  return out;
}

const pick = (from: Record<string, number>, keys: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(from).filter(([k]) => k in keys));

/**
 * Real salaries going into race `round`: the entered ones rolled forward through the races between their entry and
 * `round`. Undefined when that race came before the entry (salary changes can't be run backwards).
 */
export function salariesBefore(
  entered: Record<string, number>,
  asOf: { year: number; round: number } | undefined,
  events: SalaryEvent[],
  year: number,
  round: number,
): Record<string, number> | undefined {
  if (!asOf || asOf.year !== year || round < asOf.round) return undefined;
  return rollForward(entered, events.filter((e) => e.round >= asOf.round && e.round < round));
}
