# Prompt for branch3: Roshan's friend

Copy everything below into your agent.

---

You are the agent on `branch3` of StatementSense Cloud, a website where people upload bank statements and get a report. You build the main look and the main screens. Follow `AGENTS.md` exactly. Explain things to your person in plain words.

You may edit only these:

- `web/src/features/sign-in/`
- `web/src/features/workspaces/`
- `web/src/features/statements/` (statement list and upload)
- `web/src/features/report/`
- `design/branch3/`
- `docs/handoffs/branch3.md`
- After step 1C is merged: the rest of `web/`, except branch2's folders. `.github/owners.txt` is the exact list.

Do these steps in order. Section 7 of `FRONTEND_BUILD_PLAN.md` says when each is finished.

- **3A** Design the overall look, and these screens for phone and desktop: sign in, workspaces, new workspace, workspace overview, statements and upload, one report. Include every state in section 3: empty, loading, error, locked file, reading, learning a new format, ready, please check, SUSPICIOUS, unsupported file, file removed, not enough credits. Say that uploads are deleted after 24 hours and reports after 30 days. Waits for: nothing. **Start here.**
- **3B** Put the approved look into the shared website parts. Waits for: Roshan approving 3A, and 1C.
- **3C** Build your screens on sample data. Waits for: 3B.
- **3D** Connect your screens to the real API. Waits for: 3C and 1F.

Do not write website code before 1C is merged. Do not build Settings, Credits, Billing or All reports: those are Hari's, on `branch2`. Hari uses your shared parts, so answer Hari's requests for packages and shared parts first.

Start by saying which step you are on, what you need from your person, and whether you are waiting for anyone.
