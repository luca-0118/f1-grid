import { describe, expect, it } from 'vitest';
import { advanceContracts, canSign, isLocked, isSaturdayRace, isValidContractLength, lockdownWindow, teamValueAfterRelease } from './contracts.ts';

describe('contract length', () => {
  it('1 to 5 races, capped by races left in the season', () => {
    expect(isValidContractLength(1, 10)).toBe(true);
    expect(isValidContractLength(5, 10)).toBe(true);
    expect(isValidContractLength(0, 10)).toBe(false);
    expect(isValidContractLength(6, 10)).toBe(false);
    expect(isValidContractLength(3, 2)).toBe(false);
  });
});

describe('contracts expire automatically', () => {
  it('decrements and releases contracts that hit 0', () => {
    const { active, expired } = advanceContracts([
      { elementId: 'a', signedSalary: 20, racesLeft: 1 },
      { elementId: 'b', signedSalary: 10, racesLeft: 3 },
    ]);
    expect(expired.map((c) => c.elementId)).toEqual(['a']);
    expect(active).toEqual([{ elementId: 'b', signedSalary: 10, racesLeft: 2 }]);
  });
});

describe('release and team value', () => {
  const c = { elementId: 'a', signedSalary: 20, racesLeft: 0 };
  it('salary gains are kept', () => expect(teamValueAfterRelease(105, c, 22, false)).toBe(107));
  it('salary losses reduce team value', () => expect(teamValueAfterRelease(105, c, 18, false)).toBe(103));
  it('early release costs 3% of the current salary', () => expect(teamValueAfterRelease(105, c, 20, true)).toBe(104.4));
  it('team value never drops below the £100M floor', () => expect(teamValueAfterRelease(101, c, 15, false)).toBe(100));
});

describe('re-signing cooldown', () => {
  it('released after round 5 cannot sign for round 6, can for round 7', () => {
    expect(canSign(5, 6)).toBe(false);
    expect(canSign(5, 7)).toBe(true);
    expect(canSign(undefined, 1)).toBe(true);
  });
});

describe('lockdown', () => {
  const quali = new Date('2026-07-04T14:00:00Z');
  const race = new Date('2026-07-05T14:00:00Z');
  const w = lockdownWindow(quali, race);
  it('starts at qualifying and lifts 24 h after the race ends (race start + 2 h)', () => {
    expect(w.start.toISOString()).toBe('2026-07-04T14:00:00.000Z');
    expect(w.end.toISOString()).toBe('2026-07-06T16:00:00.000Z');
  });
  it('Saturday races lift after 48 h', () =>
    expect(lockdownWindow(quali, race, true).end.toISOString()).toBe('2026-07-07T16:00:00.000Z'));
  it('isLocked inside the window only', () => {
    expect(isLocked(new Date('2026-07-04T13:59:00Z'), w)).toBe(false);
    expect(isLocked(new Date('2026-07-05T20:00:00Z'), w)).toBe(true);
    expect(isLocked(new Date('2026-07-06T16:00:00Z'), w)).toBe(false);
  });
  it('Las Vegas (04:00 UTC Sunday, longitude −115) is a Saturday race locally; Silverstone Sunday is not', () => {
    expect(isSaturdayRace(new Date('2026-11-22T04:00:00Z'), -115.17)).toBe(true);
    expect(isSaturdayRace(new Date('2026-07-05T14:00:00Z'), -1.02)).toBe(false);
  });
});
