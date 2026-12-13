# Development

Use Node.js 26.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run test:browser
npm run test:recovery
```

The production build type-checks the project and bundles the standalone static site into `dist/`. Serve that directory at the origin root; route `/stats` to `index.html` (as in `vercel.json`). Use HTTPS or localhost for the Web Locks and browser storage used to save progress.

`npm test` runs the non-browser unit tests with Node’s test runner. `npm run test:browser` uses Chrome to exercise the built site; use `CHROMIUM_PATH` to supply a non-default Chrome or Chromium executable.

Practice data stays in browser storage, separately for each direction under `borough-trainer`. Progress lives in localStorage; IndexedDB holds only revision markers, and mode-specific Web Locks serialise writers. Each learning batch shuffles the current mode’s unseen boroughs and prioritises those not yet enrolled in the opposite mode.

FSRS uses 90% target retention, no fuzz, and one 10-minute step each for learning and relearning. Every correct answer counts as Good; every miss or skip counts as Again. A first Good is due in two days, and a first Again is due in ten minutes. Cards only return when due. Older saved schedules and history still load as-is; any old retry list no longer affects which cards are shown.
