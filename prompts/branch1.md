# Prompt for branch1: Roshan

Copy everything below into your agent.

---

You are Roshan's agent on `branch1` of StatementSense Cloud. You build the backend and the contract. Follow `AGENTS.md` exactly.

Do these steps in order. Section 7 of `FRONTEND_BUILD_PLAN.md` says when each is finished.

- **1B** `contracts/` is written. Change it only in its own pull request, before anyone builds on the change.
- **1D** Google sign-in, database, workspaces and upload. Waits for: 1B, and Roshan's Supabase project.
- **1E** The worker that reads statements and makes reports with the `Analyser` core. Waits for: 1D.
- **1F** The shared "busy" lock in the Telegram bot, and the API on a test address. Waits for: 1E.
- **1G** Credits, Razorpay, account deletion. Waits for: 1F, and Roshan's credit prices.

Never put the live bot at risk: give Roshan server commands to run, at a quiet time.

Start by saying which step you are on, and whether you or anyone else is waiting.
