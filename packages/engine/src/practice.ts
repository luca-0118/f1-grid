/** Practice laps and tyre stints, in the shape OpenF1 returns them (fields we use only). */
export interface PracticeLap {
  driverId: string;
  lap: number;
  /** Seconds; null for laps without a time. */
  duration: number | null;
  pitOut: boolean;
}

export interface PracticeStint {
  driverId: string;
  lapStart: number;
  lapEnd: number;
}

export interface PracticePace {
  /** Best single lap per driver (seconds). */
  quali: Record<string, number>;
  /** Best long-run median per driver (seconds). */
  longRun: Record<string, number>;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/**
 * One-lap and long-run pace from practice sessions. A long run is a stint with at least `minLaps` clean laps,
 * where clean = timed, not an out-lap, and within `tolerance` of the stint median (drops cool-down and traffic laps).
 * Across stints and sessions each driver keeps their fastest value.
 */
export function practicePace(laps: PracticeLap[], stints: PracticeStint[], minLaps = 5, tolerance = 0.03): PracticePace {
  const quali: Record<string, number> = {};
  const longRun: Record<string, number> = {};
  const keepMin = (into: Record<string, number>, id: string, v: number) => {
    if (!(into[id]! <= v)) into[id] = v;
  };

  for (const l of laps) if (l.duration && !l.pitOut) keepMin(quali, l.driverId, l.duration);

  for (const s of stints) {
    const times = laps
      .filter((l) => l.driverId === s.driverId && l.lap >= s.lapStart && l.lap <= s.lapEnd && l.duration && !l.pitOut)
      .map((l) => l.duration!);
    if (times.length < minLaps) continue;
    const mid = median(times);
    const clean = times.filter((t) => t <= mid * (1 + tolerance));
    if (clean.length >= minLaps) keepMin(longRun, s.driverId, median(clean));
  }
  return { quali, longRun };
}

/** Rank by time, fastest = 1. */
export function paceRanks(times: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.entries(times)
      .sort((a, b) => a[1] - b[1])
      .map(([id], i) => [id, i + 1]),
  );
}
