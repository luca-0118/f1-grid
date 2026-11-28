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
- User uses the web app on PC for now (https://luca-0118.github.io/f1-grid/); the iPhone sideload build works but is parked.
- iPhone: sideloaded (user choice). `.github/workflows/ios-sideload.yml` (manual) builds an unsigned .ipa on macos-latest (prebuild, push entitlement removed, xcodebuild without signing); user installs with Sideloadly. Bundle id / package `com.luca0118.gridrival`. Repo: github.com/luca-0118/f1-grid (user chose to make it public for free Pages), data URL https://luca-0118.github.io/f1-grid. The user commits and pushes themselves.

## GridRival rules (checked against gridrival.freshdesk.com, 28 Nov 2026)
Confirmed and implemented: improvement points vs the driver's OWN 8-race average finish rounded UP (`rollingAverageFinish`); default salary tables 22 drivers £34.0→0.4M (−1.6) / 11 constructors £30.0→4.0M (−2.6); salary change /4, round down to £0.1M, ±£2M/±£3M, min ±£0.1M; contracts 1–5 races, early release 3% of current salary, 1-race re-sign cooldown, team value floor £100M; talent driver = DOUBLE, eligibility on CURRENT salary, full roster; DSQ = 0 quali/race points; DNS race = no race points; quali DNS = no quali points; constructors score race + quali only (no sprint); overtakes from qualifying position (not grid); lockdown starts at qualifying / sprint qualifying, lifts ≥24 h after the race (48 h Saturday races, local day from circuit longitude). 650-point minimum per event exists (does not affect picks).
Point values confirmed from the user's league Settings → Scoring screenshots (28 Nov 2026): all of `DEFAULT_SCORING` matches (driver quali 50−2, race 100−3, sprint 22−1; overtake +3/place from qualifying position; improvement 1→0, 2→2, 3→4, 4→6, 5→9, 6→12, 7→16, 8→20, 9→25, 10+→30; teammate 1–3→2, 4–7→5, 8–12→8, 13+→12; completion 3 pts at 25/50/75/90% of planned laps, rounded down; constructor quali 30−1, race 60−2; no constructor sprint table).
Still assumptions:
1. Talent driver salary limit £18M.
2. "Round down" of NEGATIVE salary changes = toward zero (−0.15 → −0.1). Positive rounding confirmed by the in-app example (15.8M, 8th → +7.0/4 = 1.75 → +1.7 → 17.5M; tested). Default salary tables confirmed in-app.
3. Ties share the better rank; a sprint weekend is one salary event; a kept contract counts at its signed salary against the budget.
4. Season-start improvement averages: GridRival backfills from its "season start ranking"; we use the previous season's races.
5. The optimizer looks one race ahead; "I signed this team" saves 3-race contracts.

## Info needed from the user (they will provide it)
- Confirm repo is public + Pages enabled (Source: GitHub Actions), then the first Projections and iOS runs.
- Talent driver salary limit (assumed £18M).
