import { describe, expect, it } from 'vitest';
import { DEFAULT_PREDICTION } from './config.ts';
import { predictWeekend, rating, rng, type PastRace, type PredictInput } from './predict.ts';

const cfg = { ...DEFAULT_PREDICTION, iterations: 2000 };
const ids = ['fast', 'mid', 'slow', 'flaky'];
const drivers = ids.map((driverId, i) => ({ driverId, constructorId: `t${i % 2}` }));
// Same order every race; 'flaky' retires half the time.
const history: PastRace[] = Array.from({ length: 10 }, (_, r) => ({
  results: ids.map((driverId, i) => ({ driverId, qualifying: i + 1, race: i + 1, dnf: driverId === 'flaky' && r % 2 === 0 })),
}));
const input: PredictInput = { drivers, history, ctx: { raceLaps: 50, averageFinish: {} }, sprint: false };

describe('rng', () => {
  it('is deterministic per seed and uniform in [0,1)', () => {
    const a = rng(7);
    const b = rng(7);
    const xs = Array.from({ length: 1000 }, () => a.uniform());
    expect(xs).toEqual(Array.from({ length: 1000 }, () => b.uniform()));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThan(1);
  });
});

describe('rating', () => {
  it('is mid-grid with no history', () => expect(rating([], 22)).toBe(11.5));
  it('weights recent races more and ignores missing ones', () => {
    expect(rating([20, 1], 22)).toBeLessThan(rating([1, 20], 22));
    expect(rating([5, null, 5], 22, { ...cfg, priorRaces: 0 })).toBeCloseTo(5, 9);
  });
});

describe('predictWeekend', () => {
  const out = predictWeekend(input, cfg);
  const by = (id: string) => out.drivers.find((d) => d.id === id)!;

  it('ranks the consistently faster driver first, with sane intervals', () => {
    expect(out.drivers[0]!.id).toBe('fast');
    expect(by('fast').mean).toBeGreaterThan(by('slow').mean);
    for (const d of out.drivers) {
      expect(d.p10).toBeLessThanOrEqual(d.mean);
      expect(d.p90).toBeGreaterThanOrEqual(d.mean);
    }
    const sum = Object.values(by('mid').breakdown).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(by('mid').mean, 6);
  });

  it('shrinks DNF rates toward the field rate', () => {
    expect(by('flaky').dnfRate).toBeGreaterThan(0.3);
    expect(by('flaky').dnfRate).toBeLessThan(0.5);
    expect(by('fast').dnfRate).toBeGreaterThan(0);
  });

  it('is reproducible for a seed', () => expect(predictWeekend(input, cfg)).toEqual(out));

  it('uses the real grid once qualifying has run', () => {
    const known = predictWeekend({ ...input, knownQualifying: { slow: 1, fast: 2, mid: 3, flaky: 4 } }, cfg);
    const slow = known.drivers.find((d) => d.id === 'slow')!;
    expect(slow.qualiPos).toBe(1);
    expect(slow.breakdown.qualifying).toBe(50);
  });

  it('adds sprint points only on sprint weekends', () => {
    expect(by('fast').breakdown.sprint).toBe(0);
    const sprint = predictWeekend({ ...input, sprint: true }, cfg);
    expect(sprint.drivers.find((d) => d.id === 'fast')!.breakdown.sprint).toBeGreaterThan(15);
  });

  it('projects every constructor', () => {
    expect(out.constructors.map((c) => c.id).sort()).toEqual(['t0', 't1']);
    expect(out.constructors[0]!.mean).toBeGreaterThan(0);
  });
});

describe('practice and sprints', () => {
  it('practice pace moves a driver up', () => {
    const base = predictWeekend(input, cfg).drivers.find((d) => d.id === 'slow')!;
    const practice = { quali: { slow: 80, fast: 81, mid: 82, flaky: 83 }, longRun: { slow: 90, fast: 91, mid: 92, flaky: 93 } };
    const withP = predictWeekend({ ...input, practice }, cfg).drivers.find((d) => d.id === 'slow')!;
    expect(withP.qualiPos).toBeLessThan(base.qualiPos);
    expect(withP.mean).toBeGreaterThan(base.mean);
  });

  it('known sprint results score exactly; a missing driver scores no sprint points', () => {
    const out = predictWeekend({ ...input, sprint: true, knownSprint: { slow: 1, fast: 2, mid: 3 } }, cfg);
    const by = (id: string) => out.drivers.find((d) => d.id === id)!.breakdown.sprint;
    expect(by('slow')).toBe(22);
    expect(by('mid')).toBe(20);
    expect(by('flaky')).toBe(0);
  });
});
