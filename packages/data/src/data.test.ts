import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCache } from './cache.ts';
import { createClient } from './http.ts';
import { fetchRaces, mergeRaces, type JEntry, type JRace } from './jolpica.ts';
import { mapDrivers } from './mapping.ts';
import { buildWeekend, entryStatus } from './weekend.ts';
import { buildProjections, nextRace, prepareWeekend } from './project.ts';
import { buildCases, evaluate } from './backtest.ts';
import { DEFAULT_PREDICTION } from '@gridrival/engine';

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers });

function fakeClock() {
  let t = 0;
  const sleeps: number[] = [];
  return { now: () => t, sleep: async (ms: number) => void (sleeps.push(ms), (t += ms)), sleeps };
}

describe('http client', () => {
  it('spaces requests to the rate limit', async () => {
    const clock = fakeClock();
    const starts: number[] = [];
    const get = createClient({ rps: 3, ...clock, fetch: async () => (starts.push(clock.now()), json({})) });
    await Promise.all([get('a'), get('b'), get('c')]);
    expect(starts.map(Math.round)).toEqual([0, 333, 667]);
  });

  it('retries 429 with exponential backoff, honouring Retry-After', async () => {
    const clock = fakeClock();
    const replies = [json({}, 429), json({}, 429, { 'retry-after': '5' }), json({ ok: 1 })];
    const get = createClient({ rps: 1000, backoffMs: 100, ...clock, fetch: async () => replies.shift()! });
    expect(await get('x')).toEqual({ ok: 1 });
    expect(clock.sleeps.filter((s) => s >= 100)).toEqual([100, 5000]);
  });

  it('does not retry a 404 and gives up after the retry budget', async () => {
    const get404 = createClient({ fetch: async () => json({}, 404), ...fakeClock() });
    await expect(get404('x')).rejects.toThrow('404');
    let calls = 0;
    const get500 = createClient({ retries: 2, fetch: async () => (calls++, json({}, 500)), ...fakeClock() });
    await expect(get500('x')).rejects.toThrow('500');
    expect(calls).toBe(3);
  });
});

const entry = (driverId: string, position: number, extra: Partial<JEntry> = {}): JEntry => ({
  number: String(position + 10),
  position: String(position),
  positionText: String(position),
  Driver: { driverId, code: driverId.slice(0, 3).toUpperCase(), givenName: '', familyName: '' },
  Constructor: { constructorId: `team${Math.ceil(position / 2)}`, name: '' },
  laps: '50',
  status: 'Finished',
  ...extra,
});
const race = (round: number, Results: JEntry[], extra: Partial<JRace> = {}): JRace => ({
  season: '2025',
  round: String(round),
  raceName: `GP ${round}`,
  date: '2025-01-01',
  Circuit: { circuitId: 'c', circuitName: 'c' },
  Results,
  ...extra,
});

describe('jolpica', () => {
  it('merges a race split across pages and sorts by round', () => {
    const merged = mergeRaces([race(2, [entry('a', 1)]), race(1, [entry('b', 1)]), race(2, [entry('c', 2)])]);
    expect(merged.map((r) => r.round)).toEqual(['1', '2']);
    expect(merged[1]!.Results!.map((e) => e.Driver.driverId)).toEqual(['a', 'c']);
  });

  it('paginates until total is reached', async () => {
    const urls: string[] = [];
    const pages = [[race(1, [entry('a', 1), entry('b', 2)])], [race(1, [entry('c', 3)]), race(2, [entry('a', 1)])]];
    const get = (async (url: string) => {
      urls.push(url);
      return { MRData: { total: '4', RaceTable: { Races: pages.shift() } } };
    }) as never;
    const races = await fetchRaces(get, '2025/results', 2);
    expect(urls.map((u) => u.split('?')[1])).toEqual(['limit=2&offset=0', 'limit=2&offset=2']);
    expect(races[0]!.Results).toHaveLength(3);
  });

  it.each([
    ['1', 'Finished', 'finished'],
    ['5', '+1 Lap', 'finished'],
    ['R', 'Engine', 'dnf'],
    ['D', 'Disqualified', 'dsq'],
    ['W', 'Did not start', 'dns'],
  ])('positionText %s / %s -> %s', (positionText, status, expected) =>
    expect(entryStatus(entry('a', 1, { positionText, status }))).toBe(expected),
  );
});

describe('driver mapping', () => {
  const season = [race(1, [entry('norris', 1, { number: '4', Driver: { driverId: 'norris', code: 'NOR', givenName: '', familyName: '' } })])];
  it('maps by that season car number, falls back to code, drops unknowns', () => {
    const map = mapDrivers(
      [
        { driver_number: 4, name_acronym: 'XXX' },
        { driver_number: 1, name_acronym: 'NOR' },
        { driver_number: 99, name_acronym: 'ZZZ' },
      ] as never,
      season,
    );
    expect(map).toEqual({ 4: 'norris', 1: 'norris' });
  });
});

describe('buildWeekend', () => {
  const s2024 = { year: 2024, schedule: [], qualifying: [], sprints: [], results: [race(1, [entry('b', 1), entry('a', 2)])] };
  const s2025 = {
    year: 2025,
    schedule: [],
    qualifying: [race(1, [], { QualifyingResults: [entry('a', 1), entry('b', 2)] })],
    sprints: [],
    results: [race(1, [entry('a', 1), entry('b', 2, { positionText: 'R', status: 'Engine', laps: '10' })])],
  };

  it('joins qualifying, race and history across seasons', () => {
    const { weekend, ctx } = buildWeekend([s2025, s2024], { year: 2025, round: 1 });
    expect(ctx.raceLaps).toBe(50);
    // b: finishes 1 (2024) -> avg 1; a: 2 -> avg 2
    expect(ctx.averageFinish).toEqual({ b: 1, a: 2 });
    expect(weekend[1]).toMatchObject({ driverId: 'b', qualifying: { position: 2 }, race: { position: 2, status: 'dnf', lapsCompleted: 10 } });
    expect(weekend[0]!.sprint).toBeUndefined();
  });

  it('throws for a race without results', () =>
    expect(() => buildWeekend([s2025], { year: 2025, round: 9 })).toThrow('No results'));
});

describe('cache', () => {
  it('reuses permanent entries and refreshes the rest', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'grid-cache-'));
    const cached = createCache(dir);
    let n = 0;
    const load = async () => ++n;
    expect(await cached('season/2024', true, load)).toBe(1);
    expect(await cached('season/2024', true, load)).toBe(1);
    expect(await cached('season/2026', false, load)).toBe(2);
    expect(await cached('season/2026', false, load)).toBe(3);
    await rm(dir, { recursive: true });
  });
});

describe('projections', () => {
  const results = [race(1, [entry('a', 1), entry('b', 2)]), race(2, [entry('b', 1), entry('a', 2)])];
  const schedule = [race(1, []), race(2, []), race(3, [], { Sprint: { date: '2025-01-01' } })];
  const season = { year: 2025, schedule, results, sprints: [], qualifying: [] as JRace[] };

  it('projects the first race without results, with the last line-up', () => {
    expect(nextRace([season]).round).toBe(3);
    const file = buildProjections([season], { cfg: { ...DEFAULT_PREDICTION, iterations: 200 } });
    expect(file.race).toMatchObject({ round: 3, sprint: true, qualifyingKnown: false });
    expect(file.drivers.map((d) => d.id).sort()).toEqual(['a', 'b']);
    expect(file.names.a!.code).toBe('A');
  });

  it('uses the real grid once qualifying is in', () => {
    const q = { ...season, qualifying: [race(3, [], { QualifyingResults: [entry('b', 1), entry('a', 2)] })] };
    const file = buildProjections([q], { cfg: { ...DEFAULT_PREDICTION, iterations: 200 } });
    expect(file.race.qualifyingKnown).toBe(true);
    expect(file.drivers.find((d) => d.id === 'b')!.qualiPos).toBe(1);
  });

  it('throws when the season is over', () =>
    expect(() => nextRace([{ ...season, schedule: schedule.slice(0, 2) }])).toThrow('season is over'));
});

describe('prepareWeekend', () => {
  const results = [race(1, [entry('a', 1), entry('b', 2)]), race(2, [entry('b', 1), entry('a', 2)])];
  const schedule = [
    race(1, []),
    race(2, [], { Qualifying: { date: '2025-01-01', time: '15:00:00Z' }, SprintQualifying: { date: '2024-12-31', time: '10:00:00Z' }, Sprint: { date: '2025-01-01' } }),
  ];
  const season = {
    year: 2025,
    schedule,
    results,
    qualifying: [race(2, [], { QualifyingResults: [entry('b', 1), entry('a', 2)] })],
    sprints: [race(2, [], { SprintResults: [entry('a', 1), entry('b', 2)] })],
  };

  it('a backtest (blind) hides that weekend\'s qualifying and sprint but keeps its entry list', () => {
    const { input, meta } = prepareWeekend([season], { ref: { year: 2025, round: 2 }, blind: true });
    expect(input.knownQualifying).toBeUndefined();
    expect(input.knownSprint).toBeUndefined();
    expect(input.history).toHaveLength(1);
    expect(input.drivers.map((d) => d.driverId)).toEqual(['b', 'a']);
    expect(meta.lockdownStart).toBe('2024-12-31T10:00:00Z');
  });

  it('uses real sprint and qualifying results when not blind', () => {
    const { input, meta } = prepareWeekend([season], { ref: { year: 2025, round: 2 } });
    expect(input.knownSprint).toEqual({ a: 1, b: 2 });
    expect(meta).toMatchObject({ sprint: true, qualifyingKnown: true, sprintKnown: true });
  });
});

describe('backtest', () => {
  const ids = Array.from({ length: 20 }, (_, i) => `d${i}`);
  const results = [1, 2, 3, 4].map((round) => race(round, ids.map((id, i) => entry(id, i + 1))));
  const season = { year: 2025, schedule: results, results, qualifying: [], sprints: [] };

  it('prepares only races with a previous race and scores the pick against hindsight', () => {
    const cases = buildCases([season], [2025]);
    expect(cases.map((c) => c.round)).toEqual([2, 3, 4]);
    const { races, summary } = evaluate(cases, { ...DEFAULT_PREDICTION, iterations: 200 }, true);
    expect(races).toHaveLength(3);
    for (const r of races) {
      expect(r.team.drivers).toHaveLength(5);
      expect(r.team.actual).toBeLessThanOrEqual(r.bestActual + 1e-9);
    }
    expect(summary.spearman).toBeGreaterThan(0.5); // same order every race
  });
});

describe('cache fallback', () => {
  it('uses the last saved copy when a refresh fails, and rethrows when there is none', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'grid-cache-'));
    const warnings: string[] = [];
    const cached = createCache(dir, (m) => warnings.push(m));
    const fail = async (): Promise<number> => {
      throw new Error('401');
    };
    await expect(cached('x', false, fail)).rejects.toThrow('401');
    await cached('x', false, async () => 7);
    expect(await cached('x', false, fail)).toBe(7);
    expect(warnings[0]).toContain('using the last saved copy');
    await rm(dir, { recursive: true });
  });
});
