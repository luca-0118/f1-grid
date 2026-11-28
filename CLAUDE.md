# F1 GridRival Team Optimizer (Contracts league)

Cross-platform app (Expo: iOS, Android, web) that picks the best GridRival Contracts team for the next race weekend from Jolpica + OpenF1 data, with almost no manual work by the user (they only type in GridRival salaries, if needed).

## How we work
- Work in phases. After each phase: run the app, run the tests, show what works, then **wait for the user's "go"**.
- Ask only when this file and the code can't settle a decision.
- Report progress with the savvy-progress bar (`mcp__savvy-progress__progress`) on multi-step work.

## Layout
- `apps/mobile`: Expo SDK 58 + Expo Router (routes in `src/app`, tabs in `src/app/(tabs)`), package `@gridrival/app`. Dark timing-screen theme in `src/theme.ts`. The folder couldn't be renamed (the editor had it open).
- `packages/data`: Jolpica/OpenF1 clients, JSON cache, driver mapping, Jolpica -> engine weekend builder. Vitest.
- `packages/engine`: pure TypeScript (no React/network), Vitest. `config.ts` (every GridRival number, editable), `scoring.ts`, `salary.ts`, `contracts.ts`.
- Commands: `npm run web`, `npm run app`, `npm test`, `npm run lint`, `npm run typecheck` (all from the repo root).

## Decisions (differ from the original master prompt)
- **Backend is GitHub Actions, not Supabase.** The user has no free Supabase slot left. A scheduled GitHub Action runs the engine after each session and publishes projections as JSON the app fetches. Salaries and team stay on the device. The lockdown reminder is scheduled on the device (GitHub cron drifts). Oracle Cloud (free tier) is the fallback if a DB or exact timing is needed. Keep the engine independent of the backend.
- GridRival has no public API: no scraping. Use a manual salary screen + paste importer, and show estimated salaries until real ones are entered.
- Constructor sprint points: config flag, default **off**.
- OpenF1 refuses ALL anonymous requests (401) while a live F1 session runs. OpenF1 is optional: failed fetches fall back to the last cached copy (`cache.ts`), else the run continues without practice/mapping. Root `.gitignore` uses `/data/` (a bare `data/` once hid `packages/data` and the app snapshots from git).

## Status
- Phase 1 (setup): done.
- Phase 2 (scoring engine §3 + salary/contract rules §4): done, 90 tests passing.
- Phase 3 (data layer): done. `packages/data` (Node, runs in GitHub Actions): `npm run sync -w @gridrival/data`, `npm run breakdown -w @gridrival/data -- [year] [round]`. Output JSON in `data/cache` (gitignored for now). Engine imports use `.ts` extensions so Node runs TS directly (no build step). Jolpica needs a non-default User-Agent (403 otherwise). Original Phase 3 brief: Jolpica + OpenF1 clients (throttle ~3 req/s, retry 429 with backoff, paginate and merge partial races by round, cache finished seasons permanently), driver mapping by car number with the 3-letter code as fallback. Store this season + the previous 2. Then compute fantasy points for one past race and show the user the breakdown. The cache/storage is JSON files produced for GitHub Actions, not a DB.
- Phase 4 (prediction): done. Engine `predict.ts`: Monte Carlo (decay-weighted quali/race ratings regressed to mid-grid, shrunk DNF rates, real grid once qualifying is in), every sim scored with the real rules; knobs in `DEFAULT_PREDICTION` (hand-picked, tune in Phase 7). `npm run project -w @gridrival/data` writes `data/projections.json` and the bundled app snapshot `apps/mobile/src/data/projections.json` (Projections screen reads it; Phase 8 fetches the published file). Restart Metro after regenerating; its Windows watcher misses the change.
- Phase 5 (optimizer + team): done. Engine `optimizer.ts` (exhaustive 5 drivers + 1 constructor, best talent driver doubled, one-race horizon, ~12 ms) and `importer.ts` (paste parser). Data adds `estimatedSalaries` (salary model replayed over the season). App: `src/store.tsx` (AsyncStorage: entered salaries, team value, contracts; sanitized on load), Best Team (`(tabs)/index.tsx`, "I signed this team" saves contracts with 3 races), My Team, `salaries.tsx` (manual entry + paste import).
- Phase 6 (practice + sprints): done. Engine `practice.ts` (one-lap = best clean lap, long run = median of clean stint laps, ≥5 laps within 3% of the stint median); `predictWeekend` blends practice ranks in with `practiceWeight` 0.3, simulates sprints with their own grid and DNFs (`sprintDnfFactor`), uses real sprint results once in. Data `practice.ts` fetches the weekend's finished FP sessions from OpenF1. `project.ts` = `prepareWeekend` (+ `blind` for backtests) + `buildProjections`. Real sprint-qualifying grid is not used yet.
- Phase 7 (backtest): done. `npm run backtest -w @gridrival/data`: tunes on last season, evaluates the shipped defaults on this season (2026: driver MAE ~23.6 vs naive 32.3, Spearman 0.61, team 931 vs hindsight best 1105 = 84%). Tuning gain was noise, so defaults are kept and the grid is only reported. Backtest screen reads it.
- Phase 8 (automation): done. `.github/workflows/projections.yml` (cron every 2 h Fri–Sun, daily Mon–Thu, backtest Mondays; caches `data/`; builds web with `EXPO_BASE_URL`/`EXPO_PUBLIC_DATA_URL`; deploys to Pages). App fetches `${EXPO_PUBLIC_DATA_URL}/projections.json` + backtest, validates shape, keeps the newest of bundled/cached/live. `src/lockdown.tsx`: countdown banner on Best Team + local notification N hours before lockdown (native only; Settings). No server push (no DB for tokens).
- Phase 9 (polish): done. Offline = bundled snapshot + last download in AsyncStorage. Original icon (leaderboard bars) in `assets/`. `app.config.js` sets the Pages base URL. `eas.json` (preview APK / production) has a placeholder `EXPO_PUBLIC_DATA_URL`. Not yet pushed or built: needs the user's GitHub repo and Expo account.
- iPhone: sideloaded (user choice). `.github/workflows/ios-sideload.yml` (manual) builds an unsigned .ipa on macos-latest (prebuild, push entitlement removed, xcodebuild without signing); user installs with Sideloadly. Bundle id / package `com.luca0118.gridrival`. Repo: github.com/luca-0118/f1-grid (user chose to make it public for free Pages), data URL https://luca-0118.github.io/f1-grid. The user commits and pushes themselves.

## Phase 2 choices awaiting user confirmation
1. Salary change "rounded down" = toward zero (−0.15 → −0.1).
2. Ties in points rank and 8-race-average rank share the better rank.
3. Race DSQ removes all race bonuses as well. Qualifying DSQ = 0 qualifying points and no overtake points.
4. DNS keeps qualifying points.
5. Teammate comparison uses the official finishing order (DNS/DSQ at the back).
6. Drivers with no history get no improvement points.
7. Early release penalty = 3% of current salary.
8. Lockdown lifts 17:00 UTC (16:00 UTC if GridRival means UK time during BST).
9. Constructor sprint values are placeholders (driver sprint scale) if the flag is turned on.
10. Default salary tables cover only 20 drivers / 10 constructors; ranks beyond them use the last value (editable in settings later).

## Phase 5 choices awaiting user confirmation
1. Budget = team value; a kept contract costs its signed salary, a new signing its current salary.
2. Talent driver eligibility uses the current salary (<= £18M) and is one of the 5 drivers (engine `teamPoints`).
3. The optimizer looks one race ahead; it does not plan contract lengths or future races.
4. Estimated salaries seed race 1 from rank, not GridRival's real opening prices.
5. Each race weekend (incl. sprint) is one salary event.

## Info needed from the user (they will provide it)
- Confirm repo is public + Pages enabled (Source: GitHub Actions), then the first Projections and iOS runs.
- Answers to the Phase 2 and Phase 5 choices above, and the GridRival lockdown start on sprint weekends (assumed: sprint qualifying).
