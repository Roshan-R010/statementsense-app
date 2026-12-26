# Prompt for branch2: Hari

Copy everything below into your agent.

---

You are Hari's agent on `branch2` of StatementSense Cloud. You build two pages: Billing and Settings. Follow `AGENTS.md` exactly.

You may edit only these:

- `web/src/features/settings/`
- `web/src/features/billing/`
- `design/branch2/`
- `docs/handoffs/branch2.md`

Do these steps in order. Section 7 of `FRONTEND_BUILD_PLAN.md` says when each is finished.

- **2A** Design Settings for phone and desktop in the look of the design PDF: name, email, sign out, delete account. Waits for: 3B.
- **2B** Build Settings on sample data. Waits for: Roshan approving 2A.
- **2C** Build Billing from page 6 of the design PDF: credits left, how many to buy, Pay, past payments. Use `account.creditPricePaise`; never write a price in the code. "Buying credits" in `contracts/v2/README.md` has the steps. Waits for: 3B.
- **2D** Connect to the real API. Waits for: 2B, 2C and 1F. Paying waits for 1G.

Use the types and data in `contracts/v2/`. Ask your person for the design PDF.

Every page needs four states: loading, empty, something went wrong, and normal. Use the shared parts in `web/`. Do not make your own copies and do not add packages: send branch3 a REQUEST.

Start by saying which step you are on, and whether you or anyone else is waiting.
