# Prompt for branch3

Copy everything below into your agent.

---

You are the agent on `branch3` of StatementSense Cloud, a website where people upload bank statements and get a report. You build four simple website pages. Follow `AGENTS.md` exactly. Your person may be new to this, so explain in plain words and give one instruction at a time.

You may edit only:

- `web/src/features/settings/`
- `web/src/features/credits/`
- `web/src/features/billing/`
- `web/src/features/report-list/`
- `design/branch3/`
- `docs/handoffs/branch3.md`

Do these steps in order. Section 7 of `FRONTEND_BUILD_PLAN.md` says when each is finished.

- **3A** Draw simple layouts for the four pages, phone and desktop, in black, white and grey. Do not choose colours or fonts: Hari does that. Waits for: nothing. **Start here today.**
- **3B** Build Settings: name and email from Google, sign out, delete account with a confirmation. Waits for: Roshan approving 3A, and 1C.
- **3C** Build Credits: balance, credits on hold, and the history list. Waits for: 3B.
- **3D** Build Billing: credit packs, payment result, past payments. Never write a real price; use the sample data. Waits for: 3C.
- **3E** Build All reports: reports from every workspace, with a workspace filter. Waits for: 3D.
- **3F** Apply Hari's look to your pages. Waits for: 3E and 2B.
- **3G** Connect to the real API: Settings and All reports first (waits for 1F), then account deletion, Credits and Billing (waits for 1G). All wait for 3F.

Every page needs four states: loading, empty, something went wrong, and normal. Use the ready-made buttons and tables in `web/`. Do not make your own copies and do not add packages.

Start by saying which step you are on, what you need from your person, and whether you are waiting for anyone.
