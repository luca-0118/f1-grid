import { describe, expect, it } from 'vitest';
import { mae, spearman } from './backtest.ts';

describe('metrics', () => {
  it('mae over shared ids', () => expect(mae({ a: 10, b: 20, x: 99 }, { a: 12, b: 16 })).toBe(3));
  it('spearman is 1 for the same order, -1 for reversed, handles ties', () => {
    expect(spearman({ a: 3, b: 2, c: 1 }, { a: 30, b: 20, c: 10 })).toBeCloseTo(1, 9);
    expect(spearman({ a: 1, b: 2, c: 3 }, { a: 30, b: 20, c: 10 })).toBeCloseTo(-1, 9);
    expect(spearman({ a: 1, b: 1, c: 2 }, { a: 1, b: 1, c: 2 })).toBeCloseTo(1, 9);
  });
});
