import { describe, expect, it } from 'vitest';
import { applyEvent, defaultSalary, rankByPoints, replaySalaries, rollForward, salariesBefore, salaryChange } from './salary.ts';

describe('rankByPoints', () => {
  it('ranks highest points first; ties without a tie-break share the better rank', () =>
    expect(rankByPoints({ a: 100, b: 80, c: 80, d: 10 })).toEqual({ a: 1, b: 2, c: 2, d: 4 }));
  it('a points tie is broken by race finish (Las Vegas 2026: Bortoleto P12 13th, Lawson P14 14th)', () =>
    expect(rankByPoints({ lawson: 114, bortoleto: 114, x: 200 }, { lawson: 14, bortoleto: 12, x: 1 })).toEqual({ x: 1, bortoleto: 2, lawson: 3 }));
});

describe('default salary tables (GridRival 2026: 22 drivers, 11 constructors)', () => {
  it('drivers: £34.0M down by £1.6M per rank to £0.4M', () => {
    expect(defaultSalary(1, 'driver')).toBe(34.0);
    expect(defaultSalary(10, 'driver')).toBe(19.6);
    expect(defaultSalary(22, 'driver')).toBe(0.4);
  });
  it('constructors: £30.0M down by £2.6M per rank to £4.0M', () => {
    expect(defaultSalary(1, 'constructor')).toBe(30.0);
    expect(defaultSalary(10, 'constructor')).toBe(6.6);
    expect(defaultSalary(11, 'constructor')).toBe(4.0);
  });
  it('ranks beyond the table use the last value', () => {
    expect(defaultSalary(23, 'driver')).toBe(0.4);
    expect(defaultSalary(12, 'constructor')).toBe(4.0);
  });
});

describe('salary change = (default − current) / 4, toward zero to £0.1M, clamped', () => {
  it.each([
    ['diff +3.0 → +0.75 → +0.7', 31.0, 1, 0.7],
    ['diff −0.6 → −0.15 → −0.1', 21.8, 9, -0.1],
    ['diff +5.2 → +1.3', 28.8, 1, 1.3],
    ['no difference → 0', 34.0, 1, 0],
    ['tiny +0.1 difference → 0 (no minimum step)', 33.9, 1, 0],
    ['−0.3 difference → 0 (Qatar 2026: Sainz −0.2 stayed)', 19.9, 10, 0],
    ['big gain clamps at +2 for drivers', 20.0, 1, 2],
    ['big loss clamps at −2 for drivers', 20.0, 22, -2],
  ])('driver: %s', (_label, current, rank, expected) => expect(salaryChange(current, rank, 'driver')).toBe(expected));

  it("GridRival's in-app example: £15.8M, ranked 8th (£22.8M) → +7.0/4 = 1.75 → +£1.7M → £17.5M", () => {
    expect(salaryChange(15.8, 8, 'driver')).toBe(1.7);
    expect(applyEvent({ a: 15.8 }, { x: 8, y: 7, z: 6, w: 5, v: 4, u: 3, t: 2, a: 1.5 }, 'driver').a).toBe(17.5);
  });

  it('constructors clamp at ±3', () => {
    expect(salaryChange(10.0, 1, 'constructor')).toBe(3);
    expect(salaryChange(30.0, 10, 'constructor')).toBe(-3);
  });
  it('constructor within the clamp: (27.4 − 24.2) / 4 = 0.8', () => expect(salaryChange(24.2, 2, 'constructor')).toBe(0.8));
});

describe('estimated salaries by replaying the season', () => {
  it('first event sets the default salary for that rank, later events apply the change', () => {
    const s = replaySalaries([{ a: 100, b: 50 }, { a: 10, b: 90 }], 'driver');
    // after event 1: a = 34.0, b = 32.4. Event 2: b rank 1 → (34 − 32.4)/4 = 0.4; a rank 2 → (32.4 − 34)/4 = −0.4
    expect(s).toEqual({ a: 33.6, b: 32.8 });
  });
  it('an element joining mid-season starts from its rank default', () => {
    expect(applyEvent({ a: 20 }, { a: 1, rookie: 50 }, 'driver').rookie).toBe(34.0);
  });
});

describe('rollForward (auto-updating entered salaries)', () => {
  it('applies each race in order, drivers and constructors, and adds nobody new', () => {
    // Verstappen £32.2M wins a race (rank 1, default 34.0): +0.45 -> +0.4 = 32.6, as GridRival did after Las Vegas.
    const events = [{ round: 21, drivers: { max_verstappen: 175, other: 100 }, constructors: { mclaren: 165, x: 10 }, finish: { max_verstappen: 1, other: 2 } }];
    expect(rollForward({ max_verstappen: 32.2, mclaren: 24.5 }, events)).toEqual({ max_verstappen: 32.6, mclaren: 25.8 });
  });
  it('no races since entry = unchanged', () => expect(rollForward({ a: 10 }, [])).toEqual({ a: 10 }));
});

describe('salariesBefore (prices going into a past race)', () => {
  const events = [{ round: 22, drivers: { a: 200, b: 1 }, constructors: {}, finish: { a: 1, b: 2 } }];
  const asOf = { year: 2026, round: 22 };
  it('the race they were entered for = as entered; a later race = rolled through the races between', () => {
    expect(salariesBefore({ a: 32.2 }, asOf, events, 2026, 22)).toEqual({ a: 32.2 });
    expect(salariesBefore({ a: 32.2 }, asOf, events, 2026, 23)).toEqual({ a: 32.6 });
  });
  it('earlier races, another season or nothing entered = unknown', () => {
    expect(salariesBefore({ a: 32.2 }, asOf, events, 2026, 21)).toBeUndefined();
    expect(salariesBefore({ a: 32.2 }, asOf, events, 2027, 23)).toBeUndefined();
    expect(salariesBefore({}, undefined, events, 2026, 23)).toBeUndefined();
  });
});
