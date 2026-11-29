import AsyncStorage from '@react-native-async-storage/async-storage';
import { rollForward, type BacktestFile, type Contract, type ProjectionsFile } from '@gridrival/engine';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import backtestSnapshot from '@/data/backtest.json';
import projectionsSnapshot from '@/data/projections.json';

/**
 * Where the GitHub Action publishes projections.json / backtest.json. Empty = same origin (the web build is served
 * next to the JSON on GitHub Pages); native builds set EXPO_PUBLIC_DATA_URL to the Pages URL.
 */
export const DATA_URL = process.env.EXPO_PUBLIC_DATA_URL ?? '';

export interface Saved {
  /** Real GridRival salaries the user entered (£M); estimates fill the gaps. */
  salaries: Record<string, number>;
  /** The race the entered salaries were valid for; later results roll them forward with GridRival's formula. */
  salariesAsOf?: { year: number; round: number };
  teamValue: number;
  contracts: Contract[];
  /** The user's talent driver (double points), one of their contracted drivers. */
  talentDriverId?: string;
  /** A race the user fields only 4 drivers in; any other race uses the full roster. */
  shortRace?: { year: number; round: number };
  reminder: { enabled: boolean; hoursBefore: number };
}

export interface Data {
  projections: ProjectionsFile;
  backtest: BacktestFile;
  /** Where the shown projections came from. */
  source: 'bundled' | 'cached' | 'live';
  error?: string;
}

const KEY = 'gridrival/v1';
const DATA_KEY = 'gridrival/data/v1';
const EMPTY: Saved = { salaries: {}, teamValue: 100, contracts: [], reminder: { enabled: false, hoursBefore: 3 } };

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Stored data is untrusted (older versions, manual edits): keep only well-formed fields. */
export function sanitize(raw: unknown): Saved {
  const r = (raw ?? {}) as Partial<Saved>;
  return {
    salaries: Object.fromEntries(Object.entries(r.salaries ?? {}).filter(([, v]) => num(v) && v > 0)),
    salariesAsOf: num(r.salariesAsOf?.year) && num(r.salariesAsOf?.round) ? { year: r.salariesAsOf.year, round: r.salariesAsOf.round } : undefined,
    teamValue: num(r.teamValue) && r.teamValue > 0 ? r.teamValue : EMPTY.teamValue,
    talentDriverId: typeof r.talentDriverId === 'string' ? r.talentDriverId : undefined,
    shortRace: num(r.shortRace?.year) && num(r.shortRace?.round) ? { year: r.shortRace.year, round: r.shortRace.round } : undefined,
    contracts: Array.isArray(r.contracts)
      ? r.contracts.filter((c) => typeof c?.elementId === 'string' && num(c.signedSalary) && num(c.racesLeft))
      : [],
    reminder: {
      enabled: r.reminder?.enabled === true,
      hoursBefore: num(r.reminder?.hoursBefore) && r.reminder.hoursBefore > 0 ? r.reminder.hoursBefore : EMPTY.reminder.hoursBefore,
    },
  };
}

/** Downloaded JSON is untrusted: accept it only if it has the fields the screens read. */
export function isProjections(x: unknown): x is ProjectionsFile {
  const p = x as ProjectionsFile;
  return (
    typeof p?.generatedAt === 'string' &&
    typeof p.race?.name === 'string' &&
    typeof p.race?.lockdownStart === 'string' &&
    Array.isArray(p.race?.practiceUsed) &&
    Array.isArray(p.drivers) &&
    p.drivers.every((d) => typeof d?.id === 'string' && num(d.mean) && num(d.p10) && num(d.p90)) &&
    Array.isArray(p.constructors) &&
    p.constructors.every((c) => typeof c?.id === 'string' && num(c.mean)) &&
    typeof p.names === 'object' &&
    typeof p.estimatedSalaries?.drivers === 'object' &&
    (p.salaryEvents === undefined ||
      (Array.isArray(p.salaryEvents) &&
        p.salaryEvents.every((e) => num(e?.round) && typeof e.drivers === 'object' && typeof e.constructors === 'object')))
  );
}

export function isBacktest(x: unknown): x is BacktestFile {
  const b = x as BacktestFile;
  return typeof b?.generatedAt === 'string' && num(b.summary?.driverMae) && Array.isArray(b.races) && Array.isArray(b.grid);
}

type Store = Saved &
  Data & {
    /** Races the entered salaries were automatically updated through. */
    salariesRolled: number;
    /** Salaries exactly as entered (valid for `salariesAsOf`), before rolling forward. */
    enteredSalaries: Record<string, number>;
    /** Drivers fielded in the race shown: 4 when the user marked it short, else 5. */
    driverSlots: number;
    loaded: boolean;
    refreshing: boolean;
    update: (patch: Partial<Saved>) => void;
    refresh: () => Promise<void>;
  };
const Ctx = createContext<Store | null>(null);

const BUNDLED: Data = {
  // JSON imports get literal types; the file is produced by our own script, so a plain cast is enough.
  projections: projectionsSnapshot as unknown as ProjectionsFile,
  backtest: backtestSnapshot as BacktestFile,
  source: 'bundled',
};

/** Prefer whichever copy was generated last (ties go to the incoming copy). */
const newer = (a: ProjectionsFile, b: ProjectionsFile) => (Date.parse(b.generatedAt) >= Date.parse(a.generatedAt) ? b : a);

async function getJson(path: string): Promise<unknown> {
  const res = await fetch(`${DATA_URL}/${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Saved>(EMPTY);
  const [data, setData] = useState<Data>(BUNDLED);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [p, b] = await Promise.all([getJson('projections.json'), getJson('backtest.json').catch(() => undefined)]);
      if (!isProjections(p)) throw new Error('projections.json has an unexpected shape');
      setData((prev) => {
        const projections = newer(prev.projections, p);
        const next: Data = {
          projections,
          backtest: isBacktest(b) ? b : prev.backtest,
          source: projections === p ? 'live' : prev.source,
        };
        AsyncStorage.setItem(DATA_KEY, JSON.stringify({ projections: next.projections, backtest: next.backtest })).catch(() => {});
        return next;
      });
    } catch (e) {
      // Offline or not published yet: keep what we have and say why.
      setData((prev) => ({ ...prev, error: e instanceof Error ? e.message : String(e) }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [saved, cached] = await Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(DATA_KEY)]);
        const c = cached ? JSON.parse(cached) : undefined;
        if (saved) {
          const s = sanitize(JSON.parse(saved));
          // Salaries saved before auto-updating existed: assume they were for the race shown then.
          const shown: ProjectionsFile = isProjections(c?.projections) ? c.projections : BUNDLED.projections;
          if (Object.keys(s.salaries).length && !s.salariesAsOf) s.salariesAsOf = { year: shown.race.year, round: shown.race.round };
          setState(s);
        }
        if (isProjections(c?.projections))
          setData((prev) => {
            const projections = newer(prev.projections, c.projections);
            return {
              projections,
              backtest: isBacktest(c.backtest) ? c.backtest : prev.backtest,
              source: projections === prev.projections ? prev.source : 'cached',
            };
          });
      } catch {
        // corrupt storage: start from defaults rather than crash
      }
      setLoaded(true);
      refresh();
    })();
  }, [refresh]);

  const { projections } = data;
  // Entered salaries, brought forward through every race that has run since they were entered.
  const rolled = useMemo(() => {
    const asOf = state.salariesAsOf;
    const events = asOf && asOf.year === projections.race.year ? (projections.salaryEvents ?? []).filter((e) => e.round >= asOf.round) : [];
    return { salaries: events.length ? rollForward(state.salaries, events) : state.salaries, count: events.length };
  }, [state.salaries, state.salariesAsOf, projections]);

  const short = state.shortRace?.year === projections.race.year && state.shortRace?.round === projections.race.round;
  const driverSlots = short ? 4 : 5;

  const update = (patch: Partial<Saved>) =>
    setState((prev) => {
      // Screens edit the rolled-forward salaries, so those become the new base for the race now shown.
      const next = { ...prev, ...patch, ...('salaries' in patch ? { salariesAsOf: { year: projections.race.year, round: projections.race.round } } : {}) };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });

  return (
    <Ctx.Provider value={{ ...state, ...data, salaries: rolled.salaries, salariesRolled: rolled.count, enteredSalaries: state.salaries, driverSlots, loaded, refreshing, update, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside StoreProvider');
  return s;
}

/** Name/salary helpers bound to the projections currently shown. */
export function useNames() {
  const { projections: p, salaries } = useStore();
  return {
    nameOf: (id: string) => p.names[id]?.name ?? id,
    codeOf: (id: string) => p.names[id]?.code ?? id,
    isDriver: (id: string) => p.drivers.some((d) => d.id === id),
    /** Salary to plan with: the user's entry, else the estimate. */
    salaryOf: (id: string, entered: Record<string, number> = salaries): { value: number; estimated: boolean } => {
      if (entered[id] !== undefined) return { value: entered[id]!, estimated: false };
      const est = p.estimatedSalaries.drivers[id] ?? p.estimatedSalaries.constructors[id];
      return { value: est ?? 0, estimated: true };
    },
  };
}
