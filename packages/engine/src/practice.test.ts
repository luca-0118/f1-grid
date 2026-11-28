import { describe, expect, it } from 'vitest';
import { paceRanks, practicePace, type PracticeLap } from './practice.ts';

const laps = (driverId: string, times: (number | null)[], start = 1): PracticeLap[] =>
  times.map((duration, i) => ({ driverId, lap: start + i, duration, pitOut: i === 0 }));

describe('practicePace', () => {
  // Real shape from OpenF1 FP2 Qatar: out-lap, a long run with a cool-down lap, a soft-tyre push lap.
  const a = [...laps('a', [158.9, 89.3, 88.6, 89.9, 88.6, 88.7, 89.0, 89.2, 96.2]), ...laps('a', [120, 84.2, 110], 10)];
  const b = laps('b', [150, 90.1, 90.4, 90.2, 90.0, 90.3, 120]);
  const stints = [
    { driverId: 'a', lapStart: 1, lapEnd: 9 },
    { driverId: 'a', lapStart: 10, lapEnd: 12 },
    { driverId: 'b', lapStart: 1, lapEnd: 7 },
  ];
  const pace = practicePace([...a, ...b], stints);

  it('best clean lap is the one-lap pace (out-laps ignored)', () => expect(pace.quali).toEqual({ a: 84.2, b: 90 }));
  it('long run = median of clean stint laps, cool-down dropped, short stints ignored', () => {
    expect(pace.longRun.a).toBe(89); // 7 clean laps 88.6..89.9, the 96.2 cool-down dropped
    expect(pace.longRun.b).toBe(90.2);
  });
  it('too few laps = no long run', () => expect(practicePace(laps('c', [100, 90, 90, 90]), [{ driverId: 'c', lapStart: 1, lapEnd: 4 }]).longRun).toEqual({}));
  it('ranks fastest first', () => expect(paceRanks({ x: 91, y: 90, z: 92 })).toEqual({ y: 1, x: 2, z: 3 }));
});
