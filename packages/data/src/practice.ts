import { practicePace, type PracticeLap, type PracticePace, type PracticeStint } from '@gridrival/engine';
import type { GetJson } from './http.ts';
import type { Season } from './jolpica.ts';
import { mapDrivers } from './mapping.ts';
import { drivers, laps, sessions, stints } from './openf1.ts';

/** Practice sessions of the weekend before `raceStart` that have finished, with each driver's pace. */
export async function fetchPractice(
  get: GetJson,
  season: Season,
  raceStart: Date,
  now = new Date(),
): Promise<{ pace: PracticePace; used: string[] }> {
  const weekendStart = raceStart.getTime() - 4 * 86_400_000;
  const practice = (await sessions(get, season.year)).filter(
    (s) => s.session_type === 'Practice' && Date.parse(s.date_start) >= weekendStart && Date.parse(s.date_end) < now.getTime(),
  );
  const allLaps: PracticeLap[] = [];
  const allStints: PracticeStint[] = [];
  // Lap numbers are offset per session so stints from different sessions never overlap.
  for (const s of practice) {
    const ids = mapDrivers(await drivers(get, s.session_key), season.results.concat(season.qualifying));
    // Unmapped car numbers (reserve drivers in FP1) are dropped: they are not on the grid.
    for (const l of await laps(get, s.session_key)) {
      const driverId = ids[l.driver_number];
      if (driverId) allLaps.push({ driverId, lap: l.lap_number + s.session_key * 1000, duration: l.lap_duration, pitOut: l.is_pit_out_lap });
    }
    for (const st of await stints(get, s.session_key)) {
      const driverId = ids[st.driver_number];
      if (driverId) allStints.push({ driverId, lapStart: st.lap_start + s.session_key * 1000, lapEnd: st.lap_end + s.session_key * 1000 });
    }
  }
  return { pace: practicePace(allLaps, allStints), used: practice.map((s) => s.session_name) };
}
