import { DEFAULT_SALARY, type SalaryConfig } from './config.ts';

export type ElementKind = 'driver' | 'constructor';

/** Rank by fantasy points, highest first. Ties share the better rank (1, 2, 2, 4). */
export function rankByPoints(points: Record<string, number>): Record<string, number> {
  const sorted = Object.entries(points).sort((a, b) => b[1] - a[1]);
  const ranks: Record<string, number> = {};
  sorted.forEach(([id, pts], i) => {
    ranks[id] = i > 0 && pts === sorted[i - 1]![1] ? ranks[sorted[i - 1]![0]]! : i + 1;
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
 * clamped to ±£2M (drivers) / ±£3M (constructors), at least ±£0.1M when the difference is not zero.
 */
export function salaryChange(current: number, rank: number, kind: ElementKind, cfg: SalaryConfig = DEFAULT_SALARY): number {
  // Integer steps (tenths of £1M) so 0.1 + 0.2 style float drift can't flip a rounding.
  const toSteps = (x: number) => Math.round(x / cfg.step);
  const diff = toSteps(defaultSalary(rank, kind, cfg)) - toSteps(current);
  if (diff === 0) return 0;
  const max = toSteps(kind === 'driver' ? cfg.driverMaxChange : cfg.constructorMaxChange);
  let steps = Math.trunc(diff / cfg.divisor);
  if (steps === 0) steps = Math.sign(diff);
  steps = Math.max(-max, Math.min(max, steps));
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
): Record<string, number> {
  const ranks = rankByPoints(points);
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
): Record<string, number> {
  return events.reduce<Record<string, number>>((salaries, points) => applyEvent(salaries, points, kind, cfg), {});
}
