import type { PredictionConfig } from './config.ts';

export interface BacktestRace {
  year: number;
  round: number;
  name: string;
  /** Mean absolute error of projected vs actual driver points. */
  driverMae: number;
  /** Spearman rank correlation of projected vs actual driver points. */
  spearman: number;
  /** The optimizer's pick (estimated salaries, £100M) and what it really scored. */
  team: { drivers: string[]; constructorId: string; talentDriverId?: string; projected: number; actual: number };
  /** Best possible team in hindsight under the same salaries and budget. */
  bestActual: number;
}

export interface BacktestSummary {
  races: number;
  driverMae: number;
  constructorMae: number;
  /** MAE of the naive "same points as last race" forecast, for comparison. */
  naiveMae: number;
  spearman: number;
  teamActual: number;
  bestActual: number;
}

/** The JSON the backtest publishes and the Backtest screen reads. */
export interface BacktestFile {
  generatedAt: string;
  tunedOn: number[];
  evaluatedOn: number[];
  /** The config that was evaluated (what the app uses). */
  config: PredictionConfig;
  /** Tuning grid (best first): each tried setting and its driver MAE on the tuning seasons. Not auto-applied. */
  grid: { gridWeight: number; raceNoise: number; qualiNoise: number; decay: number; driverMae: number }[];
  summary: BacktestSummary;
  races: BacktestRace[];
  names: Record<string, { code: string; name: string }>;
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function mae(predicted: Record<string, number>, actual: Record<string, number>): number {
  const ids = Object.keys(actual).filter((id) => predicted[id] !== undefined);
  return mean(ids.map((id) => Math.abs(predicted[id]! - actual[id]!)));
}

/** Average ranks (ties share the mean rank), highest value = rank 1. */
function ranks(values: number[]): number[] {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]);
  const out = new Array<number>(values.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
    for (let k = i; k <= j; k++) out[order[k]![1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return out;
}

/** Spearman rank correlation (Pearson on tie-averaged ranks) over ids present in both. */
export function spearman(predicted: Record<string, number>, actual: Record<string, number>): number {
  const ids = Object.keys(actual).filter((id) => predicted[id] !== undefined);
  if (ids.length < 2) return 0;
  const a = ranks(ids.map((id) => predicted[id]!));
  const b = ranks(ids.map((id) => actual[id]!));
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < ids.length; i++) {
    num += (a[i]! - ma) * (b[i]! - mb);
    da += (a[i]! - ma) ** 2;
    db += (b[i]! - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 0;
}
