import { DEFAULT_CONTRACTS, type ContractConfig } from './config.ts';

export interface Contract {
  elementId: string;
  /** Salary when signed (£M). */
  signedSalary: number;
  /** Races still to run on this contract, including the next one. */
  racesLeft: number;
}

export function isValidContractLength(races: number, racesLeftInSeason: number, cfg = DEFAULT_CONTRACTS): boolean {
  return Number.isInteger(races) && races >= cfg.minContractRaces && races <= Math.min(cfg.maxContractRaces, racesLeftInSeason);
}

/**
 * Team value change when an element leaves: its salary gain is kept and a loss reduces team value.
 * An early release also costs `earlyReleasePenalty` of the current salary. The result never drops below the floor.
 */
export function teamValueAfterRelease(
  teamValue: number,
  contract: Contract,
  currentSalary: number,
  early: boolean,
  cfg: ContractConfig = DEFAULT_CONTRACTS,
): number {
  const penalty = early ? currentSalary * cfg.earlyReleasePenalty : 0;
  return Math.max(cfg.teamValueFloor, round2(teamValue + (currentSalary - contract.signedSalary) - penalty));
}

/** A released element sits out `resignCooldownRaces` races: released after round 5 → signable again for round 7. */
export function canSign(releasedAfterRound: number | undefined, nextRound: number, cfg = DEFAULT_CONTRACTS): boolean {
  return releasedAfterRound === undefined || nextRound > releasedAfterRound + cfg.resignCooldownRaces;
}

/** After a race: every contract has one race fewer; contracts reaching 0 are released automatically. */
export function advanceContracts(contracts: Contract[]): { active: Contract[]; expired: Contract[] } {
  const next = contracts.map((c) => ({ ...c, racesLeft: c.racesLeft - 1 }));
  return { active: next.filter((c) => c.racesLeft > 0), expired: next.filter((c) => c.racesLeft <= 0) };
}

/**
 * Lockdown runs from the start of qualifying (sprint qualifying on sprint weekends: pass that as `lockStart`) until
 * 24 h after the race ends, 48 h for races held on a Saturday (local time). GridRival says "at least": an
 * investigation can keep it locked longer, so `end` is the earliest unlock.
 */
export function lockdownWindow(
  lockStart: Date,
  raceStart: Date,
  saturdayRace = false,
  cfg = DEFAULT_CONTRACTS,
): { start: Date; end: Date } {
  const hours = cfg.raceDurationHours + (saturdayRace ? cfg.saturdayUnlockAfterRaceHours : cfg.unlockAfterRaceHours);
  return { start: lockStart, end: new Date(raceStart.getTime() + hours * 3_600_000) };
}

/** Local weekday of a race from its UTC start and the circuit longitude (15° per hour, no DST: good to ~1 h). */
export function isSaturdayRace(raceStart: Date, longitude: number): boolean {
  return new Date(raceStart.getTime() + (longitude / 15) * 3_600_000).getUTCDay() === 6;
}

export function isLocked(now: Date, window: { start: Date; end: Date }): boolean {
  return now >= window.start && now < window.end;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
