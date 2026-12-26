# StatementSense frontend

Run `npm install` and `npm run dev` in this directory. The first screen opens at `/` and uses invented data from `../contracts/samples.ts`.

This is a React, Vite, and TypeScript frontend. Selecting a PDF or Excel file opens the ready-made workspace. File selection stays in browser memory. Uploading, sign-in, and report generation await the API.

Each feature can provide `src/features/<name>/page.tsx` with a default React component. The shared menu loads it automatically and shows “Coming soon” until the file exists.
