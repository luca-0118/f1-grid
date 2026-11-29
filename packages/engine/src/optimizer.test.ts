import { describe, expect, it } from 'vitest';
import { optimizeTeam, type Element } from './optimizer.ts';
import { rng } from './predict.ts';
import { teamPoints } from './scoring.ts';

const el = (id: string, points: number, salary: number): Element => ({ id, points, salary });

describe('optimizeTeam', () => {
  it('matches a brute force over teamPoints on random fields', () => {
    const { uniform } = rng(3);
    for (let trial = 0; trial < 20; trial++) {
      const drivers = Array.from({ length: 9 }, (_, i) => el(`d${i}`, Math.round(uniform() * 150), Math.round(uniform() * 300) / 10 + 3));
      const constructors = Array.from({ length: 4 }, (_, i) => el(`c${i}`, Math.round(uniform() * 150), Math.round(uniform() * 250) / 10 + 5));
      const salaries = Object.fromEntries([...drivers, ...constructors].map((e) => [e.id, e.salary]));
      const pts = (list: Element[]) => Object.fromEntries(list.map((e) => [e.id, e.points]));

      let bestPoints = -1;
      const ids = drivers.map((d) => d.id);
      for (let mask = 0; mask < 1 << 9; mask++) {
        const five = ids.filter((_, i) => mask & (1 << i));
        if (five.length !== 5) continue;
        for (const c of constructors) {
          if (five.reduce((s, id) => s + salaries[id]!, 0) + c.salary > 100) continue;
          for (const talent of [undefined, ...five.filter((id) => salaries[id]! <= 18)])
            bestPoints = Math.max(bestPoints, teamPoints({ drivers: five, constructorId: c.id, talentDriverId: talent }, pts(drivers), pts(constructors), salaries));
        }
      }
      const [best] = optimizeTeam({ drivers, constructors, teamValue: 100 });
      expect(best?.points ?? -1).toBe(bestPoints);
    }
  });

  const drivers = [el('a', 100, 30), el('b', 90, 25), el('c', 80, 20), el('d', 70, 17), el('e', 60, 10), el('f', 10, 5)];
  const constructors = [el('X', 100, 30), el('Y', 50, 5)];

  it('respects the budget and doubles the best talent driver (salary <= 18)', () => {
    const [best] = optimizeTeam({ drivers, constructors, teamValue: 100 });
    expect(best!.cost).toBeLessThanOrEqual(100);
    expect(best!.talentDriverId).toBe('d');
    // a..e + Y = 107 is over budget. Dropping c or d both score 450; the cheaper (drop c, 92) wins the tie.
    expect(best).toMatchObject({ drivers: ['a', 'b', 'd', 'e', 'f'], constructorId: 'Y', points: 100 + 90 + 70 * 2 + 60 + 10 + 50, cost: 92 });
  });

  it('kept contracts cost their signed salary; returns ranked alternatives', () => {
    const contracts = [{ elementId: 'a', signedSalary: 20, racesLeft: 2 }];
    const options = optimizeTeam({ drivers, constructors, teamValue: 100, contracts, top: 3 });
    expect(options[0]).toMatchObject({ keep: ['a'], release: [], cost: 97 });
    expect(options).toHaveLength(3);
    expect(options[0]!.points).toBeGreaterThanOrEqual(options[1]!.points);
  });

  it('an early release costs 3% of salary from the budget', () => {
    const contracts = [{ elementId: 'f', signedSalary: 5, racesLeft: 3 }];
    const [best] = optimizeTeam({ drivers, constructors, teamValue: 110, contracts });
    expect(best!.release).toEqual(['f']);
    expect(best!.budget).toBeCloseTo(109.85, 9);
  });
});

describe('short roster (4 drivers this race)', () => {
  const drivers = [el('a', 100, 30), el('b', 90, 25), el('c', 80, 20), el('d', 70, 17), el('e', 60, 10), el('f', 10, 5)];
  it('picks 4 drivers and no talent driver', () => {
    const [best] = optimizeTeam({ drivers, constructors: [el('Y', 50, 5)], teamValue: 100, driverSlots: 4 });
    expect(best!.drivers).toHaveLength(4);
    expect(best!.talentDriverId).toBeUndefined();
    expect(best).toMatchObject({ drivers: ['a', 'b', 'c', 'd'], points: 100 + 90 + 80 + 70 + 50 });
  });
});
