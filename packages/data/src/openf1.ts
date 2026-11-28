import type { GetJson } from './http.ts';

export const OPENF1 = 'https://api.openf1.org/v1';

export interface OSession {
  session_key: number;
  meeting_key: number;
  session_name: string;
  session_type: string;
  date_start: string;
  date_end: string;
  year: number;
  circuit_short_name: string;
}
export interface ODriver {
  session_key: number;
  driver_number: number;
  name_acronym: string;
  full_name: string;
  team_name: string;
}

export const sessions = (get: GetJson, year: number) => get<OSession[]>(`${OPENF1}/sessions?year=${year}`);
export const drivers = (get: GetJson, sessionKey: number) => get<ODriver[]>(`${OPENF1}/drivers?session_key=${sessionKey}`);

export interface OLap {
  driver_number: number;
  lap_number: number;
  lap_duration: number | null;
  is_pit_out_lap: boolean;
}
export interface OStint {
  driver_number: number;
  lap_start: number;
  lap_end: number;
}

export const laps = (get: GetJson, sessionKey: number) => get<OLap[]>(`${OPENF1}/laps?session_key=${sessionKey}`);
export const stints = (get: GetJson, sessionKey: number) => get<OStint[]>(`${OPENF1}/stints?session_key=${sessionKey}`);
