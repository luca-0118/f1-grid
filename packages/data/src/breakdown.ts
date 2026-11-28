// Usage: npm run breakdown -w @gridrival/data -- [year] [round]   (default: the last race with results)
import { scoreConstructors, scoreDrivers } from '@gridrival/engine';
import { syncAll } from './sync.ts';
import { buildWeekend } from './weekend.ts';

const { seasons } = await syncAll();
const [y, r] = process.argv.slice(2).map(Number);
const latest = seasons.filter((s) => s.results.length).at(-1)!;
const year = y || latest.year;
const round = r || Number(seasons.find((s) => s.year === year)!.results.at(-1)!.round);

const { weekend, ctx, raceName } = buildWeekend(seasons, { year, round });
const rows = scoreDrivers(weekend, ctx).sort((a, b) => b.total - a.total);
console.log(`\n${raceName} (round ${round}, ${ctx.raceLaps} laps)\n`);
console.table(
  rows.map((b) => {
    const d = weekend.find((w) => w.driverId === b.driverId)!;
    return {
      driver: b.driverId,
      team: d.constructorId,
      Q: d.qualifying.position,
      R: `${d.race.position}${d.race.status === 'finished' ? '' : ` ${d.race.status}`}`,
      avgRank: ctx.averageRank[b.driverId],
      quali: b.qualifying,
      race: b.race,
      sprint: b.sprint,
      overtake: b.overtake,
      improve: b.improvement,
      mate: b.teammate,
      complete: b.completion,
      total: b.total,
    };
  }),
);
console.table(scoreConstructors(weekend).sort((a, b) => b.total - a.total));
