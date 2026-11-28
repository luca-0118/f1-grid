import { describe, expect, it } from 'vitest';
import { applyEvent, defaultSalary, rankByPoints, replaySalaries, salaryChange } from './salary.ts';

describe('rankByPoints', () => {
  it('ranks highest points first; ties share the better rank', () =>
    expect(rankByPoints({ a: 100, b: 80, c: 80, d: 10 })).toEqual({ a: 1, b: 2, c: 2, d: 4 }));
});

describe('default salary tables', () => {
  it('driver ranks 1–20', () => {
    expect(defaultSalary(1, 'driver')).toBe(33.0);
    expect(defaultSalary(10, 'driver')).toBe(17.7);
    expect(defaultSalary(20, 'driver')).toBe(0.7);
  });
  it('constructor ranks 1–10', () => {
    expect(defaultSalary(1, 'constructor')).toBe(30.0);
    expect(defaultSalary(10, 'constructor')).toBe(4.8);
  });
  it('ranks beyond the table (22 drivers / 11 constructors) use the last value', () => {
    expect(defaultSalary(22, 'driver')).toBe(0.7);
    expect(defaultSalary(11, 'constructor')).toBe(4.8);
  });
});

describe('salary change = (default − current) / 4, toward zero to £0.1M, clamped', () => {
  it.each([
    ['diff +3.0 → +0.75 → +0.7', 30.0, 1, 0.7],
    ['diff −0.6 → −0.15 → −0.1', 20.0, 9, -0.1],
    ['diff +5.2 → +1.3', 27.8, 1, 1.3],
    ['no difference → 0', 33.0, 1, 0],
    ['tiny +0.1 difference → minimum +0.1', 32.9, 1, 0.1],
    ['tiny −0.3 difference → minimum −0.1', 18.0, 10, -0.1],
    ['big gain clamps at +2 for drivers', 20.0, 1, 2],
    ['big loss clamps at −2 for drivers', 20.0, 20, -2],
  ])('driver: %s', (_label, current, rank, expected) => expect(salaryChange(current, rank, 'driver')).toBe(expected));

  it('constructors clamp at ±3', () => {
    expect(salaryChange(10.0, 1, 'constructor')).toBe(3);
    expect(salaryChange(30.0, 10, 'constructor')).toBe(-3);
  });
  it('constructor within the clamp: (27.2 − 24.0) / 4 = 0.8', () => expect(salaryChange(24.0, 2, 'constructor')).toBe(0.8));
});

describe('estimated salaries by replaying the season', () => {
  it('first event sets the default salary for that rank, later events apply the change', () => {
    const s = replaySalaries([{ a: 100, b: 50 }, { a: 10, b: 90 }], 'driver');
    // after event 1: a = 33.0, b = 31.3. Event 2: b rank 1 → (33 − 31.3)/4 = 0.425 → +0.4; a rank 2 → (31.3 − 33)/4 → −0.4
    expect(s).toEqual({ a: 32.6, b: 31.7 });
  });
  it('an element joining mid-season starts from its rank default', () => {
    expect(applyEvent({ a: 20 }, { a: 1, rookie: 50 }, 'driver').rookie).toBe(33.0);
  });
});
