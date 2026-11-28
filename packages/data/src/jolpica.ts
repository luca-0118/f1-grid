import type { GetJson } from './http.ts';

export const JOLPICA = 'https://api.jolpi.ca/ergast/f1';

export interface JDriver {
  driverId: string;
  code?: string;
  permanentNumber?: string;
  givenName: string;
  familyName: string;
}
export interface JEntry {
  number: string;
  position: string;
  positionText?: string;
  Driver: JDriver;
  Constructor: { constructorId: string; name: string };
  grid?: string;
  laps?: string;
  status?: string;
}
export interface JRace {
  season: string;
  round: string;
  raceName: string;
  date: string;
  time?: string;
  Circuit: { circuitId: string; circuitName: string; Location?: { lat: string; long: string } };
  Results?: JEntry[];
  QualifyingResults?: JEntry[];
  SprintResults?: JEntry[];
  Qualifying?: { date: string; time?: string };
  Sprint?: { date: string; time?: string };
  SprintQualifying?: { date: string; time?: string };
}
interface Page {
  MRData: { total: string; offset: string; limit: string; RaceTable: { Races: JRace[] } };
}

const LIST_KEYS = ['Results', 'QualifyingResults', 'SprintResults'] as const;

/** Pages split a race's entries; merge them back into one race per round, in round order. */
export function mergeRaces(races: JRace[]): JRace[] {
  const byRound = new Map<string, JRace>();
  for (const race of races) {
    const have = byRound.get(race.round);
    if (!have) {
      byRound.set(race.round, { ...race });
      continue;
    }
    for (const key of LIST_KEYS) if (race[key]) have[key] = [...(have[key] ?? []), ...race[key]];
  }
  return [...byRound.values()].sort((a, b) => Number(a.round) - Number(b.round));
}

/** Fetch every page of a Jolpica list (`path` like "2025/results") and merge partial races. */
export async function fetchRaces(get: GetJson, path: string, limit = 100): Promise<JRace[]> {
  const races: JRace[] = [];
  for (let offset = 0; ; offset += limit) {
    const page = await get<Page>(`${JOLPICA}/${path}/?limit=${limit}&offset=${offset}`);
    races.push(...page.MRData.RaceTable.Races);
    if (offset + limit >= Number(page.MRData.total)) break;
  }
  return mergeRaces(races);
}

export interface Season {
  year: number;
  schedule: JRace[];
  results: JRace[];
  qualifying: JRace[];
  sprints: JRace[];
}

export async function fetchSeason(get: GetJson, year: number): Promise<Season> {
  return {
    year,
    schedule: await fetchRaces(get, `${year}/races`),
    results: await fetchRaces(get, `${year}/results`),
    qualifying: await fetchRaces(get, `${year}/qualifying`),
    sprints: await fetchRaces(get, `${year}/sprint`),
  };
}
