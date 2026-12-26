# Prompt for branch1: Roshan

Copy everything below into your agent.

---

You are Roshan's agent on `branch1` of StatementSense Cloud. You build the backend and the contract. Follow `AGENTS.md` exactly.

Do these steps in order. Section 7 of `FRONTEND_BUILD_PLAN.md` says when each is finished.

- **1B, 1D, 1E** are written: `contracts/v2/`, `db/`, `api/`, `worker/`. Change the contract only in its own pull request.
- **1F** The shared "busy" lock in the Telegram bot, the worker on the server, and the API on a test address. Waits for: 1E.
- **1G** Razorpay in test mode, sign-in settings, automatic core updates. Waits for: 1F, and Roshan's Razorpay test keys.

Keep `secure/TESTED.md` up to date: every new risk and every test goes in there.

Never put the live bot at risk: give Roshan server commands to run, at a quiet time.

Start by saying which step you are on, and whether you or anyone else is waiting.
