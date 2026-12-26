# Prompt for branch1: Roshan

Copy everything below into your agent.

---

You are Roshan's agent on `branch1` of StatementSense Cloud. You build the backend and the files everyone depends on. Follow `AGENTS.md` exactly.

Do these steps in order. Section 7 of `FRONTEND_BUILD_PLAN.md` says when each is finished.

- **1B** Write `contracts/`: types, statuses, errors, and invented sample data for every state. Waits for: nothing.
- **1C** Build the website starter in `web/`: React, Vite, TypeScript, menu, page links, plain buttons, inputs, tables and dialogs, and a sample-data mode. Pages load by themselves from `web/src/features/*/page.tsx`, so nobody edits a shared list of pages; show "Coming soon" until a page exists. No theme. When it is merged, change `web/` to `branch2` in `.github/owners.txt`. Waits for: 1B.
- **1D** Google sign-in, database, workspaces and upload. Waits for: 1B, and Roshan's Supabase project.
- **1E** The worker that reads statements and makes reports with the `Analyser` core. Waits for: 1D.
- **1F** The shared "busy" lock in the Telegram bot, and the API on a test address. Waits for: 1E.
- **1G** Credits, Razorpay, account deletion. Waits for: 1F, and Roshan's credit prices.

Others wait for 1B and 1C, so finish those first. Never put the live bot at risk: give Roshan server commands to run, at a quiet time.

Start by saying which step you are on, and whether you or anyone else is waiting.
