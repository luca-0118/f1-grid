# F1 GridRival Team Optimizer (Contracts)

Picks the best GridRival Contracts team for the next race weekend from Jolpica (results) and OpenF1 (practice) data.
The only manual work: type or paste your GridRival salaries (estimates are shown until you do).

Monorepo (npm workspaces):

- `apps/mobile`: Expo + Expo Router app (iOS, Android, web). Salaries, team and contracts stay on the device.
- `packages/engine`: pure TypeScript: scoring, salary model, contracts, Monte Carlo prediction, practice pace,
  optimizer, paste importer, backtest metrics (Vitest).
- `packages/data`: Node scripts for the backend: API clients, JSON cache, projections and backtest.
- `.github/workflows/projections.yml`: the backend. A scheduled GitHub Action rebuilds the projections
  (every 2 h on race weekends, daily otherwise, backtest weekly) and publishes them with the web app to GitHub Pages.

## Commands (repo root)

```
npm install
npm run web          # app in the browser
npm run app          # Expo dev server (scan the QR code with Expo Go)
npm test             # engine + data tests
npm run lint
npm run typecheck

npm run project -w @gridrival/data    # next race projections -> data/ + the app's bundled snapshot
npm run backtest -w @gridrival/data   # backtest + tuning grid -> data/ + bundled snapshot
npm run breakdown -w @gridrival/data -- 2025 5   # fantasy points breakdown of one past race
```

After regenerating the bundled JSON, restart the Expo dev server (Metro's file watcher on Windows can miss it).

## Deploy (one-time setup)

1. Push this repo to GitHub.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. **Actions → Projections → Run workflow** once. The site appears at `https://<user>.github.io/<repo>/`, with
   `projections.json` and `backtest.json` next to it.
4. For the phone apps, put that URL into `apps/mobile/eas.json` (`EXPO_PUBLIC_DATA_URL`).

## Phone builds (EAS)

```
npm install -g eas-cli
cd apps/mobile
eas login
eas build --profile preview --platform android   # installable APK
eas build --profile production --platform all     # store builds (needs Apple/Google developer accounts)
```

`eas build` asks for the iOS bundle identifier / Android package name the first time and can write them into `app.json`.

## Offline

The app ships with the latest projections and backtest built in, saves every successful download on the device and
uses the newest copy it has, so it works without a connection (showing when the data is from).

Secrets go in `.env` files (git-ignored) or GitHub Actions secrets, never in the repo. None are needed today.
