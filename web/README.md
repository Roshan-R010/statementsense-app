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

## Putting it online

The website runs at https://statementsense.pages.dev, the Cloudflare Pages project `statementsense` (`wrangler.jsonc`). It takes the place of the first landing page there, from the `statementsense-website` repository. `host/serve.ts` hands `/api` to our API and opens the app at its own addresses. The build writes the browser's security rules: a new outside address, such as a font, must be added in `public-pages.ts`.

- Try it, uploads nothing: `npm run host`
- Put it online: `npm run host -- --live`. It refuses changes that are not in `main`, sample data, and keys in the website, and tries the addresses afterwards.
- Something wrong: in Cloudflare, the project's Deployments keep every older version. "Rollback" brings one back.

The first time:

1. In Cloudflare, the project's Settings, Build, Branch control: turn off automatic deployments, or a push to `statementsense-website` puts the old page back.
2. branch1: `APP_URL=https://statementsense.pages.dev` in `statementsense-app/.env`, then `node local-settings.mjs` and `npx wrangler secret bulk .dev.vars` in `api/`.
3. In Supabase, Authentication, URL Configuration: the address as Site URL, and with `/**` in Redirect URLs.
4. The Google sign-in published, and the worker running on the server.
