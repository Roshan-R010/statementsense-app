# StatementSense frontend

React, Vite and TypeScript. Run `npm install` and `npm run dev` in this directory.

**Without any setting it uses sample data.** Nothing is sent anywhere, there is no sign-in, and changes stay in the browser tab. Design pages this way. `/workspaces/wsp_1` has a report in every status. Other useful paths: `/sign-in`, `/workspaces`, `/workspaces/wsp_1/reports/rpt_ready`, `/billing?payment=pay_paid`.

**With real data** it needs `web/.env.local` (never in git; ask Roshan):

| Setting | What |
|---|---|
| `VITE_SIGN_IN=on` | Google sign-in and our API in place of sample data |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_KEY` | The project and its publishable key (`sb_publishable_...`) |
| `API_URL` | Where `npm run dev` sends `/api` |

## Data

Pages never import samples or call `fetch`. They ask `src/backend`: `backend.reports(id)` and so on, the same calls for sample and real data. `useLoaded(key, load, working)` loads something for a page, says when it is loading or failed, and asks again while a report is being made. Every failure has a `message` that may be shown.

Each feature can provide `src/features/<name>/page.tsx` with a default React component. The menu loads it by itself.
