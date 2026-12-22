# PersAI Dashboard

The seller dashboard for PersAI. Sellers use it to manage orders, catalogue and stock, and view sales figures.

## Run locally

Use Node.js 24 and run:

```sh
npm ci
npm run dev
```

The development preview is at `/dashboard/preview`.

## Check a change

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npx playwright install chromium
```

Run the browser suite with `PW_CHANNEL=chromium npm run test:e2e` in Bash, or set `$env:PW_CHANNEL = 'chromium'` before `npm run test:e2e` in PowerShell.
