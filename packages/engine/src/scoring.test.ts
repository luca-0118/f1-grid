import { describe, expect, it } from 'vitest';
import { DEFAULT_SCORING } from './config.ts';
import {
  rollingAverageFinish,
  completionPoints,
  improvementPoints,
  overtakePoints,
  scoreConstructors,
  scoreDrivers,
  teammatePoints,
  teamPoints,
  type DriverWeekend,
  type SessionStatus,
} from './scoring.ts';

function weekend(
  driverId: string,
  constructorId: string,
  quali: number | null,
  race: number | null,
  opts: { status?: SessionStatus; qualiStatus?: SessionStatus; laps?: number; sprint?: number; sprintStatus?: SessionStatus } = {},
): DriverWeekend {
  return {
    driverId,
    constructorId,
    qualifying: { position: quali, status: opts.qualiStatus ?? 'finished' },
    race: { position: race, status: opts.status ?? 'finished', lapsCompleted: opts.laps ?? 0 },
    sprint: opts.sprint === undefined ? undefined : { position: opts.sprint, status: opts.sprintStatus ?? 'finished' },
  };
}

const ctx = { raceLaps: 78, averageFinish: {} as Record<string, number> };
const one = (d: DriverWeekend, c = ctx) => scoreDrivers([d], c)[0]!;

describe('driver qualifying: 50 − 2·(pos−1)', () => {
  it.each([
    [1, 50],
    [2, 48],
    [10, 32],
    [22, 8],
  ])('P%i = %i', (pos, pts) => expect(one(weekend('a', 'x', pos, null)).qualifying).toBe(pts));
});

describe('driver race: 100 − 3·(pos−1)', () => {
  it.each([
    [1, 100],
    [2, 97],
    [10, 73],
    [22, 37],
  ])('P%i = %i', (pos, pts) => expect(one(weekend('a', 'x', null, pos)).race).toBe(pts));
});

describe('driver sprint: 22 − (pos−1)', () => {
  it.each([
    [1, 22],
    [8, 15],
    [22, 1],
  ])('P%i = %i', (pos, pts) => expect(one(weekend('a', 'x', null, null, { sprint: pos })).sprint).toBe(pts));
});

describe('overtake points: +3 per net place gained from qualifying position', () => {
  it('gaining 6 places = 18', () => expect(overtakePoints(10, 4)).toBe(18));
  it('losing places is never negative', () => expect(overtakePoints(4, 10)).toBe(0));
  it('same place = 0', () => expect(overtakePoints(5, 5)).toBe(0));
  it('non-qualifier gets none', () => expect(overtakePoints(null, 1)).toBe(0));
  it('uses qualifying position, not grid: Q3 (penalty to the back of the grid) finishing P1 = 6', () =>
    expect(one(weekend('a', 'x', 3, 1)).overtake).toBe(6));
});

describe('improvement points vs 8-race-average rank', () => {
  it.each([
    [1, 0],
    [2, 2],
    [3, 4],
    [4, 6],
    [5, 9],
    [6, 12],
    [7, 16],
    [8, 20],
    [9, 25],
    [10, 30],
    [15, 30],
  ])('%i places improved = %i', (gained, pts) => expect(improvementPoints(20, 20 - gained)).toBe(pts));
  it('worked example: average rank 7th, finishes 3rd = 4 places = 6 points', () =>
    expect(one(weekend('a', 'x', 3, 3), { raceLaps: 78, averageFinish: { a: 7 } }).improvement).toBe(6));
  it('finishing at or below the average rank = 0', () => {
    expect(improvementPoints(5, 5)).toBe(0);
    expect(improvementPoints(5, 9)).toBe(0);
  });
  it('driver with no history = 0', () => expect(improvementPoints(undefined, 1)).toBe(0));
});

describe('beating teammate', () => {
  it.each([
    [1, 2],
    [3, 2],
    [4, 5],
    [7, 5],
    [8, 8],
    [12, 8],
    [13, 12],
    [20, 12],
  ])('margin %i = %i', (margin, pts) => expect(teammatePoints(margin)).toBe(pts));
  it('only the driver ahead scores', () => {
    const [a, b] = scoreDrivers([weekend('a', 'x', 1, 2), weekend('b', 'x', 2, 7)], ctx);
    expect(a!.teammate).toBe(5);
    expect(b!.teammate).toBe(0);
  });
  it('a teammate DNF still counts by classified position', () => {
    const [a] = scoreDrivers([weekend('a', 'x', 1, 5), weekend('b', 'x', 2, 18, { status: 'dnf' })], ctx);
    expect(a!.teammate).toBe(12);
  });
});

describe('completion: 3 points each at 25/50/75/90% of laps (floored)', () => {
  // 78 laps: thresholds 19, 39, 58, 70
  it.each([
    [0, 0],
    [18, 0],
    [19, 3],
    [39, 6],
    [57, 6],
    [58, 9],
    [70, 12],
    [78, 12],
  ])('%i laps of 78 = %i', (laps, pts) => expect(completionPoints(laps, 78)).toBe(pts));
  it('worked example: 78-lap race, 75% bonus after lap 58', () => {
    expect(completionPoints(58, 78) - completionPoints(57, 78)).toBe(3);
  });
});

describe('special cases', () => {
  it('DNF scores race points from the classified position, plus bonuses', () => {
    const r = one(weekend('a', 'x', 10, 15, { status: 'dnf', laps: 40 }));
    expect(r.race).toBe(58);
    expect(r.completion).toBe(6);
  });
  it('DNS: no race points and no bonus points (qualifying still counts)', () => {
    const r = one(weekend('a', 'x', 10, 22, { status: 'dns' }), { raceLaps: 78, averageFinish: { a: 22 } });
    expect(r).toMatchObject({ qualifying: 32, race: 0, overtake: 0, improvement: 0, teammate: 0, completion: 0 });
  });
  it('race DSQ: 0 for the race, qualifying still counts', () => {
    const r = one(weekend('a', 'x', 1, 1, { status: 'dsq', laps: 78 }));
    expect(r).toMatchObject({ qualifying: 50, race: 0, completion: 0, total: 50 });
  });
  it('qualifying DSQ: 0 qualifying points and no overtake points, race still counts', () => {
    const r = one(weekend('a', 'x', 1, 5, { qualiStatus: 'dsq' }));
    expect(r).toMatchObject({ qualifying: 0, race: 88, overtake: 0 });
  });
  it('sprint DSQ = 0', () => expect(one(weekend('a', 'x', null, null, { sprint: 1, sprintStatus: 'dsq' })).sprint).toBe(0));
});

describe('full driver breakdown', () => {
  it('sums every category', () => {
    const d = weekend('a', 'x', 8, 3, { laps: 78, sprint: 4 });
    const r = scoreDrivers([d, weekend('b', 'x', 9, 10)], { raceLaps: 78, averageFinish: { a: 7 } })[0]!;
    // quali 36, race 94, sprint 19, overtake 15, improvement 6, teammate 5, completion 12
    expect(r).toEqual({
      driverId: 'a',
      qualifying: 36,
      race: 94,
      sprint: 19,
      overtake: 15,
      improvement: 6,
      teammate: 5,
      completion: 12,
      total: 187,
    });
  });
});

describe('constructors (sum over both cars)', () => {
  const cars = [weekend('a', 'x', 1, 1, { sprint: 1 }), weekend('b', 'x', 2, 2, { sprint: 2 })];
  it('qualifying 30 − (pos−1) per car, race 60 − 2·(pos−1) per car', () => {
    expect(scoreConstructors(cars)[0]).toEqual({ constructorId: 'x', qualifying: 59, race: 118, sprint: 0, total: 177 });
  });
  it('P22 = 9 qualifying, 18 race', () => {
    expect(scoreConstructors([weekend('a', 'y', 22, 22)])[0]).toMatchObject({ qualifying: 9, race: 18 });
  });
  it('sprint points only when the config flag is on', () => {
    const cfg = { ...DEFAULT_SCORING, constructor: { ...DEFAULT_SCORING.constructor, sprintEnabled: true } };
    expect(scoreConstructors(cars, cfg)[0]!.sprint).toBe(22 + 21);
  });
  it('DNS and DSQ cars score 0 for that session', () => {
    const r = scoreConstructors([weekend('a', 'x', 1, 1, { status: 'dsq' }), weekend('b', 'x', 2, 20, { status: 'dns' })])[0]!;
    expect(r).toMatchObject({ qualifying: 59, race: 0 });
  });
});

describe('talent driver', () => {
  const team = { drivers: ['a', 'b', 'c', 'd', 'e'], constructorId: 'x', talentDriverId: 'e' };
  const pts = { a: 10, b: 10, c: 10, d: 10, e: 20 };
  const sal = { a: 30, b: 25, c: 20, d: 19, e: 18 };
  it('scores double when salary ≤ £18M', () => expect(teamPoints(team, pts, { x: 50 }, sal)).toBe(40 + 40 + 50));
  it('without a talent pick nobody doubles', () =>
    expect(teamPoints({ ...team, talentDriverId: undefined }, pts, { x: 50 }, sal)).toBe(60 + 50));
  it('rejects a talent driver over £18M', () => expect(() => teamPoints(team, pts, {}, { ...sal, e: 18.1 })).toThrow());
  it('rejects a talent driver when the roster is not full', () =>
    expect(() => teamPoints({ ...team, drivers: ['a', 'e'] }, pts, {}, sal)).toThrow());
});

describe('no qualifying time (DNS in qualifying)', () => {
  it('scores 0 qualifying points but overtakes from the official place (Verstappen, Australia 2026: 20th -> 6th)', () => {
    const r = one(weekend('a', 'x', 20, 6, { qualiStatus: 'dns' }));
    expect(r.qualifying).toBe(0);
    expect(r.overtake).toBe(14 * 3);
  });
});

describe('8-race rolling average finish (rounded up)', () => {
  it("GridRival's example: 3,1,1,1,1,1,9,3 averages 2.5, rounded up to 3", () =>
    expect(rollingAverageFinish({ a: [3, 1, 1, 1, 1, 1, 9, 3] })).toEqual({ a: 3 }));
  it('uses only the last 8 races; an exact average stays put; no races = absent', () =>
    expect(rollingAverageFinish({ a: [20, 20, 1, 1, 1, 1, 1, 1, 1, 1], b: [2, 2, 2, 2], c: [] })).toEqual({ a: 1, b: 2 }));
  it('improvement counts places above the rounded-up average (finish 2nd vs avg 3 = 1 place = 0 pts, 1st = 2 places)', () => {
    expect(one(weekend('a', 'x', 5, 2), { raceLaps: 78, averageFinish: { a: 3 } }).improvement).toBe(0);
    expect(one(weekend('a', 'x', 5, 1), { raceLaps: 78, averageFinish: { a: 3 } }).improvement).toBe(2);
  });
});
