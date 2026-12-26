# StatementSense frontend

Run `npm install` and `npm run dev` in this directory. The first screen opens at `/` and uses invented data from `../contracts/samples.ts`.

This is a React, Vite, and TypeScript frontend. Selecting a PDF or Excel file opens the ready-made workspace. File selection stays in browser memory. The workspace list, statement statuses and single-report screen use invented samples from `contracts/samples.ts`. The sign-in page offers sample continuation while Google sign-in is unavailable. Uploading, authentication and report generation await the API.

Useful sample paths are `/sign-in`, `/workspaces`, `/workspaces/wsp_1/statements`, and `/reports/rpt_ready`. The statements page can preview every contract status and a zero-credit state. No real file is transmitted in sample mode.

Each feature can provide `src/features/<name>/page.tsx` with a default React component. The shared menu loads it automatically and shows “Coming soon” until the file exists.
