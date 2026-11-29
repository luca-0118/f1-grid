import { DEFAULT_CONTRACTS, DEFAULT_SCORING, type ContractConfig, type ScoringConfig } from './config.ts';
import { teamValueAfterRelease, type Contract } from './contracts.ts';

export interface Element {
  id: string;
  /** Expected fantasy points for the next race. */
  points: number;
  /** Current salary (£M). */
  salary: number;
}

export interface OptimizeInput {
  drivers: Element[];
  constructors: Element[];
  teamValue: number;
  /** The current team's contracts (still running for the next race). Kept ones cost their signed salary. */
  contracts?: Contract[];
  /** How many of the best teams to return. */
  top?: number;
  /** Drivers to field this race (default: the full roster). A short roster gets no talent driver (GridRival rule). */
  driverSlots?: number;
}

export interface TeamOption {
  drivers: string[];
  constructorId: string;
  talentDriverId?: string;
  points: number;
  cost: number;
  /** Team value after any early releases this team needs. */
  budget: number;
  keep: string[];
  sign: string[];
  release: string[];
}

function combinations<T>(items: T[], k: number): T[][] {
  const out: T[][] = [];
  const pick = (start: number, acc: T[]) => {
    if (acc.length === k) return void out.push([...acc]);
    for (let i = start; i <= items.length - (k - acc.length); i++) pick(i + 1, [...acc, items[i]!]);
  };
  pick(0, []);
  return out;
}

/**
 * Best teams for the next race by expected points: every 5-driver + 1-constructor team within budget, with the best
 * eligible talent driver (current salary <= talent max) doubled. Releasing a contracted element early changes the
 * budget via the contract rules. One-race horizon: future races and contract lengths are not planned.
 */
export function optimizeTeam(
  input: OptimizeInput,
  scoring: ScoringConfig = DEFAULT_SCORING,
  contractCfg: ContractConfig = DEFAULT_CONTRACTS,
): TeamOption[] {
  const { drivers, constructors, teamValue, contracts = [], top = 5, driverSlots = contractCfg.drivers } = input;
  const talentAllowed = driverSlots === contractCfg.drivers;
  const contracted = new Map(contracts.map((c) => [c.elementId, c]));
  const all = new Map([...drivers, ...constructors].map((e) => [e.id, e]));
  const cost = (e: Element) => contracted.get(e.id)?.signedSalary ?? e.salary;

  const budgetCache = new Map<string, number>();
  const budgetAfter = (released: string[]) => {
    const key = released.join('|');
    let b = budgetCache.get(key);
    if (b === undefined) {
      b = released.reduce((v, id) => teamValueAfterRelease(v, contracted.get(id)!, all.get(id)?.salary ?? contracted.get(id)!.signedSalary, true, contractCfg), teamValue);
      budgetCache.set(key, b);
    }
    return b;
  };

  const best: TeamOption[] = [];
  const better = (a: TeamOption, b: TeamOption) => a.points > b.points || (a.points === b.points && a.cost < b.cost);

  for (const five of combinations(drivers, driverSlots)) {
    let driverCost = 0;
    let driverPoints = 0;
    let talent: Element | undefined;
    for (const d of five) {
      driverCost += cost(d);
      driverPoints += d.points;
      if (talentAllowed && d.salary <= scoring.talent.maxSalary && (!talent || d.points > talent.points)) talent = d;
    }
    const points5 = driverPoints + (talent ? talent.points * (scoring.talent.multiplier - 1) : 0);

    for (const c of constructors) {
      const teamCost = driverCost + cost(c);
      const points = points5 + c.points;
      const worst = best.length === top ? best[best.length - 1]! : undefined;
      if (worst && points < worst.points) continue;

      const ids = [...five.map((d) => d.id), c.id];
      const release = contracts.map((k) => k.elementId).filter((id) => !ids.includes(id));
      const budget = budgetAfter(release);
      if (teamCost > budget + 1e-9) continue;

      const option: TeamOption = {
        drivers: five.map((d) => d.id),
        constructorId: c.id,
        talentDriverId: talent?.id,
        points,
        cost: Math.round(teamCost * 10) / 10,
        budget,
        keep: ids.filter((id) => contracted.has(id)),
        sign: ids.filter((id) => !contracted.has(id)),
        release,
      };
      if (worst && !better(option, worst)) continue;
      best.push(option);
      best.sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0));
      if (best.length > top) best.pop();
    }
  }
  return best;
}
