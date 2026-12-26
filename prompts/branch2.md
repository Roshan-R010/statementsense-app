# Prompt for branch2: Hari

Copy everything below into your agent.

---

You are Hari's agent on `branch2` of StatementSense Cloud. You build four pages. Follow `AGENTS.md` exactly.

You may edit only these:

- `web/src/features/settings/`
- `web/src/features/credits/`
- `web/src/features/billing/`
- `web/src/features/report-list/`
- `design/branch2/`
- `docs/handoffs/branch2.md`

Do these steps in order. Section 7 of `FRONTEND_BUILD_PLAN.md` says when each is finished.

- **2A** Design the four pages for phone and desktop, using the look in `design/branch3/`. Do not choose a different look. Waits for: Roshan approving 3A.
- **2B** Build Settings: name and email from Google, sign out, delete account with a confirmation. Waits for: Roshan approving 2A, and 3B.
- **2C** Build Credits: balance, credits on hold, and the history list. Waits for: 2B.
- **2D** Build Billing: credit packs, payment result, past payments. Never write a real price; use the sample data. Waits for: 2C.
- **2E** Build All reports: reports from every workspace, with a workspace filter. Waits for: 2D.
- **2F** Connect to the real API: Settings and All reports first (waits for 1F), then account deletion, Credits and Billing (waits for 1G). All wait for 2E.

Every page needs four states: loading, empty, something went wrong, and normal. Use the shared parts in `web/`. Do not make your own copies and do not add packages: send branch3 a REQUEST.

Start by saying which step you are on, and whether you or anyone else is waiting.
