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

/** Lockdown runs from the start of qualifying until `unlockHourUtc` on the day after the race. */
export function lockdownWindow(qualifyingStart: Date, raceStart: Date, cfg = DEFAULT_CONTRACTS): { start: Date; end: Date } {
  const end = new Date(
    Date.UTC(raceStart.getUTCFullYear(), raceStart.getUTCMonth(), raceStart.getUTCDate() + 1, cfg.unlockHourUtc),
  );
  return { start: qualifyingStart, end };
}

export function isLocked(now: Date, window: { start: Date; end: Date }): boolean {
  return now >= window.start && now < window.end;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}
