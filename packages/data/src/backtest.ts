// Usage: npm run backtest -w @gridrival/data  -> data/backtest.json + the app's bundled snapshot
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_PREDICTION,
  mae,
  mean,
  optimizeTeam,
  predictWeekend,
  scoreConstructors,
  scoreDrivers,
  spearman,
  type BacktestFile,
  type BacktestRace,
  type PredictionConfig,
} from '@gridrival/engine';
import type { Season } from './jolpica.ts';
import { estimateSalaries, prepareWeekend, type PreparedWeekend } from './project.ts';
import { syncAll } from './sync.ts';
import { buildWeekend } from './weekend.ts';

interface Case {
  year: number;
  round: number;
  prepared: PreparedWeekend;
  actualDrivers: Record<string, number>;
  actualConstructors: Record<string, number>;
  /** Each driver's points in their previous race (naive baseline). */
  previous: Record<string, number>;
  salaries: ReturnType<typeof estimateSalaries>;
}

/** Every race of `years` with results, prepared blind (only what was known before qualifying). */
export function buildCases(seasons: Season[], years: number[]): Case[] {
  const cases: Case[] = [];
  let previous: Record<string, number> = {};
  for (const s of [...seasons].sort((a, b) => a.year - b.year))
    for (const r of s.results) {
      const ref = { year: s.year, round: Number(r.round) };
      const { weekend, ctx } = buildWeekend(seasons, ref);
      const actualDrivers = Object.fromEntries(scoreDrivers(weekend, ctx).map((b) => [b.driverId, b.total]));
      if (years.includes(s.year) && previous && Object.keys(previous).length) {
        cases.push({
          ...ref,
          prepared: prepareWeekend(seasons, { ref, blind: true }),
          actualDrivers,
          actualConstructors: Object.fromEntries(scoreConstructors(weekend).map((c) => [c.constructorId, c.total])),
          previous,
          salaries: estimateSalaries(seasons, ref.year, ref.round),
        });
      }
      previous = actualDrivers;
    }
  return cases;
}

const optimize = (drivers: Record<string, number>, constructors: Record<string, number>, salaries: Case['salaries']) =>
  optimizeTeam({
    // Elements without an estimate yet (first race of a season, new drivers) get a mid-table £15M.
    drivers: Object.entries(drivers).map(([id, points]) => ({ id, points, salary: salaries.drivers[id] ?? 15 })),
    constructors: Object.entries(constructors).map(([id, points]) => ({ id, points, salary: salaries.constructors[id] ?? 15 })),
    teamValue: 100,
    top: 1,
  })[0];

export function evaluate(cases: Case[], cfg: PredictionConfig, withTeams: boolean) {
  const races: BacktestRace[] = [];
  const constructorErr: number[] = [];
  const naive: number[] = [];
  for (const c of cases) {
    const out = predictWeekend(c.prepared.input, cfg);
    const projected = Object.fromEntries(out.drivers.map((d) => [d.id, d.mean]));
    const projectedC = Object.fromEntries(out.constructors.map((t) => [t.id, t.mean]));
    constructorErr.push(mae(projectedC, c.actualConstructors));
    naive.push(mae(c.previous, c.actualDrivers));

    let team: BacktestRace['team'] = { drivers: [], constructorId: '', projected: 0, actual: 0 };
    let bestActual = 0;
    if (withTeams) {
      const pick = optimize(projected, projectedC, c.salaries);
      const best = optimize(c.actualDrivers, c.actualConstructors, c.salaries);
      if (pick) {
        const actual =
          pick.drivers.reduce((s, id) => s + (c.actualDrivers[id] ?? 0) * (id === pick.talentDriverId ? 2 : 1), 0) +
          (c.actualConstructors[pick.constructorId] ?? 0);
        team = { drivers: pick.drivers, constructorId: pick.constructorId, talentDriverId: pick.talentDriverId, projected: pick.points, actual };
      }
      bestActual = best?.points ?? 0;
    }
    races.push({
      year: c.year,
      round: c.round,
      name: c.prepared.meta.name,
      driverMae: mae(projected, c.actualDrivers),
      spearman: spearman(projected, c.actualDrivers),
      team,
      bestActual,
    });
  }
  return {
    races,
    summary: {
      races: races.length,
      driverMae: mean(races.map((r) => r.driverMae)),
      constructorMae: mean(constructorErr),
      naiveMae: mean(naive),
      spearman: mean(races.map((r) => r.spearman)),
      teamActual: mean(races.map((r) => r.team.actual)),
      bestActual: mean(races.map((r) => r.bestActual)),
    },
  };
}

/** Grid-search the main model knobs on the tuning seasons by driver MAE. */
export function tune(cases: Case[], base: PredictionConfig, iterations = 400) {
  const grid: BacktestFile['grid'] = [];
  for (const gridWeight of [0.2, 0.4, 0.6])
    for (const raceNoise of [1.5, 2.5, 3.5])
      for (const qualiNoise of [1.5, 2.5, 3.5])
        for (const decay of [0.75, 0.85, 0.93]) {
          const cfg = { ...base, gridWeight, raceNoise, qualiNoise, decay, iterations };
          grid.push({ gridWeight, raceNoise, qualiNoise, decay, driverMae: evaluate(cases, cfg, false).summary.driverMae });
        }
  grid.sort((a, b) => a.driverMae - b.driverMae);
  const { gridWeight, raceNoise, qualiNoise, decay } = grid[0]!;
  return { grid, config: { ...base, gridWeight, raceNoise, qualiNoise, decay } };
}

const OUTPUTS = ['../../../data/backtest.json', '../../../apps/mobile/src/data/backtest.json'].map((p) => fileURLToPath(new URL(p, import.meta.url)));

if (import.meta.main) {
  const { seasons } = await syncAll();
  const latest = Math.max(...seasons.map((s) => s.year));
  const tunedOn = [latest - 1];
  const evaluatedOn = [latest];
  const t0 = Date.now();
  const { grid, config } = tune(buildCases(seasons, tunedOn), DEFAULT_PREDICTION);
  console.log(`tuned on ${tunedOn} in ${((Date.now() - t0) / 1000).toFixed(0)} s:`, { gridWeight: config.gridWeight, raceNoise: config.raceNoise, qualiNoise: config.qualiNoise, decay: config.decay, mae: grid[0]!.driverMae });

  const evalCases = buildCases(seasons, evaluatedOn);
  // Grade the config the app ships (defaults). The tuning grid is reported, not auto-applied: on 2025/2026 the
  // best setting beat the defaults by <0.1 pt MAE in-sample and lost out-of-sample, i.e. noise.
  const used = { ...DEFAULT_PREDICTION, iterations: 2000 };
  const { races, summary } = evaluate(evalCases, used, true);
  const names: BacktestFile['names'] = {};
  for (const s of seasons) for (const r of s.results) for (const e of r.Results ?? []) {
    names[e.Driver.driverId] = { code: e.Driver.code ?? e.Driver.familyName.slice(0, 3).toUpperCase(), name: `${e.Driver.givenName} ${e.Driver.familyName}` };
    names[e.Constructor.constructorId] = { code: e.Constructor.name.slice(0, 3).toUpperCase(), name: e.Constructor.name };
  }
  const file: BacktestFile = { generatedAt: new Date().toISOString(), tunedOn, evaluatedOn, config: used, grid, summary, races, names };
  const json = JSON.stringify(file, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v), 1);
  for (const path of OUTPUTS) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, json);
  }
  console.log(`evaluated on ${evaluatedOn}:`, summary);
  console.log('default config MAE on tuning set for comparison:', grid.find((g) => g.gridWeight === DEFAULT_PREDICTION.gridWeight && g.raceNoise === DEFAULT_PREDICTION.raceNoise && g.qualiNoise === DEFAULT_PREDICTION.qualiNoise && g.decay === DEFAULT_PREDICTION.decay));
}
