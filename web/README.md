# StatementSense frontend

Run `npm install` and `npm run dev` in this directory. The first screen opens at `/` and uses invented data from `../contracts/v2/samples.ts`.

This is a React, Vite, and TypeScript frontend. The upload page accepts 1 to 6 PDF or Excel files and a workspace choice. File selection and workspace changes stay in browser memory. The workspace and report pages use invented samples from `contracts/v2/samples.ts`. The sign-in form is a sample preview; its password is not sent or saved. Uploading, authentication, report generation, and report downloads await the API.

Useful sample paths are `/sign-in`, `/workspaces`, `/workspaces/wsp_1`, and `/workspaces/wsp_1/reports/rpt_ready`. The report page can preview every contract status. No real file is transmitted in sample mode.

Each feature can provide `src/features/<name>/page.tsx` with a default React component. The shared menu loads it automatically and shows “Coming soon” until the file exists.
