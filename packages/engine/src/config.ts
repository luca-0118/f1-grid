// Every GridRival number lives here so Settings can edit it without touching the rules code.

export interface LinearTable {
  /** Points for P1. */
  p1: number;
  /** Points lost per place below P1. Result is never below 0. */
  perPlace: number;
}

export interface ScoringConfig {
  driver: {
    qualifying: LinearTable;
    race: LinearTable;
    sprint: LinearTable;
    /** Points per net position gained from qualifying position to race finish. */
    overtakePerPosition: number;
    /** Index = positions improved (0..9); last value applies to anything higher. */
    improvement: number[];
    /** Beating-teammate bands: points for margins >= minMargin, checked from the top. */
    teammate: { minMargin: number; points: number }[];
    /** Race-distance fractions that each earn `completionPoints`. */
    completionThresholds: number[];
    completionPoints: number;
  };
  constructor: {
    qualifying: LinearTable;
    race: LinearTable;
    /** Unconfirmed whether constructors score sprints; off by default. */
    sprintEnabled: boolean;
    sprint: LinearTable;
  };
  talent: {
    maxSalary: number;
    multiplier: number;
  };
}

export const DEFAULT_SCORING: ScoringConfig = {
  driver: {
    qualifying: { p1: 50, perPlace: 2 },
    race: { p1: 100, perPlace: 3 },
    sprint: { p1: 22, perPlace: 1 },
    overtakePerPosition: 3,
    improvement: [0, 0, 2, 4, 6, 9, 12, 16, 20, 25, 30],
    teammate: [
      { minMargin: 13, points: 12 },
      { minMargin: 8, points: 8 },
      { minMargin: 4, points: 5 },
      { minMargin: 1, points: 2 },
    ],
    completionThresholds: [0.25, 0.5, 0.75, 0.9],
    completionPoints: 3,
  },
  constructor: {
    qualifying: { p1: 30, perPlace: 1 },
    race: { p1: 60, perPlace: 2 },
    sprintEnabled: false,
    // shortcut: placeholder values (driver sprint scale), replace if GridRival confirms constructor sprint points.
    sprint: { p1: 22, perPlace: 1 },
  },
  talent: { maxSalary: 18, multiplier: 2 },
};

export interface SalaryConfig {
  /** Default salary (£M) by fantasy-points rank; ranks past the end use the last value. */
  driverDefaults: number[];
  constructorDefaults: number[];
  /** Change = (default − current) / divisor, rounded toward zero to step. */
  divisor: number;
  step: number;
  driverMaxChange: number;
  constructorMaxChange: number;
}

export const DEFAULT_SALARY: SalaryConfig = {
  // GridRival help centre "F1 Driver and Constructor Salaries (Advanced)", 2026 grid: 22 drivers / 11 constructors.
  driverDefaults: [
    34.0, 32.4, 30.8, 29.2, 27.6, 26.0, 24.4, 22.8, 21.2, 19.6, 18.0, 16.4, 14.8, 13.2, 11.6, 10.0, 8.4, 6.8, 5.2, 3.6,
    2.0, 0.4,
  ],
  constructorDefaults: [30.0, 27.4, 24.8, 22.2, 19.6, 17.0, 14.4, 11.8, 9.2, 6.6, 4.0],
  divisor: 4,
  step: 0.1,
  driverMaxChange: 2,
  constructorMaxChange: 3,
};

export interface ContractConfig {
  startBudget: number;
  teamValueFloor: number;
  drivers: number;
  constructors: number;
  minContractRaces: number;
  maxContractRaces: number;
  earlyReleasePenalty: number;
  /** Races a released element must sit out before it can be re-signed. */
  resignCooldownRaces: number;
  /** GridRival: lockdown lifts "at least 24 hours after the completion of the race", 48 h for Saturday races. */
  unlockAfterRaceHours: number;
  saturdayUnlockAfterRaceHours: number;
  /** Assumed race length, to turn the race start into its completion time. */
  raceDurationHours: number;
}

export const DEFAULT_CONTRACTS: ContractConfig = {
  startBudget: 100,
  teamValueFloor: 100,
  drivers: 5,
  constructors: 1,
  minContractRaces: 1,
  maxContractRaces: 5,
  earlyReleasePenalty: 0.03,
  resignCooldownRaces: 1,
  unlockAfterRaceHours: 24,
  saturdayUnlockAfterRaceHours: 48,
  raceDurationHours: 2,
};

export interface PredictionConfig {
  iterations: number;
  seed: number;
  /** Weight of a race n races ago = decay^n. */
  decay: number;
  /** Pseudo-races at mid-grid mixed into each rating so thin histories regress to the middle. */
  priorRaces: number;
  /** Std-dev (positions) of the per-session noise added to ratings. */
  qualiNoise: number;
  raceNoise: number;
  /** Share of the race order taken from the grid slot (rest from race pace). */
  gridWeight: number;
  /** DNF rate = (dnfs + priorRaces·globalRate) / (races + priorRaces) over the last `dnfWindow` races. */
  dnfWindow: number;
  /** Weight of this weekend's practice rank vs the historical rating (0 = ignore practice). */
  practiceWeight: number;
  /** Sprint DNF rate = race DNF rate × this (roughly a third of the distance). */
  sprintDnfFactor: number;
}

// shortcut: hand-picked defaults, tune them with the Phase 7 backtest.
export const DEFAULT_PREDICTION: PredictionConfig = {
  iterations: 5000,
  seed: 1,
  decay: 0.85,
  priorRaces: 1,
  qualiNoise: 2.5,
  raceNoise: 3.5,
  gridWeight: 0.4,
  dnfWindow: 16,
  practiceWeight: 0.3,
  sprintDnfFactor: 0.35,
};
