# StatementSense Cloud: build plan

Working checklist for three people. Last updated 26 December 2026.

| Person | Agent | Branch | Area |
|---|---|---|---|
| Roshan | Claude | `branch1` | Backend and contract |
| Hari | Codex | `branch2` | Frontend, later: billing, settings |
| Roshan's friend | To be confirmed | `branch3` | Frontend, now: overall look, sign-in, main page, workspaces, report |

How to read the labels:

- **Verified**: seen in the `Analyser` code on 26 December 2026 (branch `work-branch`, commit `a3597e4`).
- **Recommendation**: a suggestion. Follow it unless Roshan changes it.
- **Question**: needs an answer from the automation owner (Roshan).
- **Proposed**: a design for something that does not exist yet.

## 1. Confirmed scope and exclusions

**In scope**

- Sign in. The design shows email and password; Google was the earlier choice. Set up at the very end.
- Credits belong to the account and are shared across all its workspaces.
- A user can create many personal workspaces, such as "Personal finances" or "Business expenses".
- Statements and their reports belong to one workspace.
- Main flow: sign in → drop 1 to 6 statements of one bank on the main page → the report is made by itself → it is in "Workspace 1", or in the workspace chosen from the dropdown.
- Account pages: billing (balance, buy credits, past payments) and settings.

**Out of scope**

- Shared workspaces, team members, invitations and roles.
- Chat: no chat screens, chat APIs or "ask about statements" features. On hold.
- The Telegram bot. It is a separate product.

**Cloud and Telegram are separate**

- Separate customers, payments and databases. No account linking. They share one server for heavy work, but run as separate programs.
- A Telegram plan gives no Cloud access. Cloud credits do not work in Telegram.
- Only the core code is shared: reading statements and making reports. It is changed only in the `Analyser` repo.

**What exists today**

- [x] Verified: the live automation is a Telegram bot written in Python. **It has no web API.** No Cloud integration exists.
- [x] Verified: the core has two entry points in `analyser/service.py`: `read_file` (one statement) and `make_report` (one PDF from one or more read statements). It does not depend on the Telegram code.
- [x] Verified: the bot has its own plans, teams and Razorpay payment links. Cloud does not reuse its customer data.

## 2. Decisions

A ticked line is decided by Roshan. For an unticked line, follow it until Roshan changes it.

- [x] **Designs.** 26 Dec 2026: "StatementSense theme options.pdf", 8 pages. Roshan sends it to branch2 and branch3. It replaces the earlier screen list.
- [x] **Workspaces.** 26 Dec 2026: a report can be made from the main page. By default it goes into a new "Workspace 1", "Workspace 2" and so on, which can be renamed. Or the person picks an existing workspace from a dropdown.
- [x] **What one credit pays for.** 26 Dec 2026: 1 report, made from 1 to 6 statements uploaded together. The billing design says "One credit reads one statement": change that text to "One credit makes one report, from up to 6 statements". ₹49 a credit (Roshan, 28 December 2026; the design says ₹50).
- [x] **Same bank, all or nothing.** 26 Dec 2026: the files of one report must be of one bank. If one file fails, no report is made and the credit comes back.
- [x] **When a credit is charged.** Held when the file has arrived, charged when the report is ready, returned if it fails.
- [x] **Free credits for new users.** 1, once for each email address.
- [x] **Report retention.** 180 days, then the PDF and its numbers are deleted.
- [ ] **Uploaded file.** Deleted as soon as its report is ready, and after 24 hours at the latest.
- [x] **One report at a time** for each person, in all workspaces together. 26 Dec 2026.
- [ ] **Limits.** PDF, XLSX and XLS up to 20 MB. 30 readings a day and 20 uploads an hour for each person.
- [ ] **AI for unknown layouts.** Off until Roshan chooses a daily limit in rupees. The AI self-fix is not used.
- [x] **Staff access to statements.** None. "Send to support" is not in the designs, so it is not built.
- [x] **Payments.** Razorpay, one time, no renewal. Credits are added only after our server has asked Razorpay.
- [ ] **Refunds.** Failed readings return the credit by themselves. Money refunds follow a written policy.
- [ ] **Policies.** Publish Cloud's own privacy policy, terms and refund policy before real customers upload anything.
- [x] **Hosting.** No new server. Website and API on Cloudflare's free plan, Supabase's free plan, and the worker on the Telegram bot's server with a memory limit and lower priority. One heavy job at a time across both products.

## 3. Screens

**Menu:** New analysis, Workspaces, Billing, Settings. The credits left and **Buy credits** are always visible. There is no "All reports" or "Credits" page in the designs, so those two are dropped.

| Screen | Path | Design page | Must show |
|---|---|---|---|
| Sign in | `/sign-in` | 1 | Email and password, forgot password, create an account |
| Main page | `/` | 2 | Drop or choose 1 to 6 files, workspace dropdown, Generate report, create a workspace |
| Workspaces | `/workspaces` | 3 | Name, "Opened today", "Processing statement", search, sort, rename and delete in the ⋯ menu |
| New workspace | on the list | 5 | Name, Cancel, Create workspace |
| Workspace | `/workspaces/:id` | 7, 8 | Simple and Detailed view, Add statement, Open report, Download |
| Report | `/workspaces/:id/reports/:reportId` | 4 | Red box, five tabs, Download report |
| Billing | `/billing` | 6 | Credits left, − 1 +, Pay, past payments |
| Settings | `/settings` | not designed yet | Name, email, sign out, delete account |

**Not in the designs, but needed:**

- [ ] The chosen files before generating: a list of up to 6, each with a remove button, and "All from the same bank".
- [ ] A locked file: a password field with its name, and the wrong-password message.
- [ ] Files of different banks: say so, and let the person choose again.
- [ ] A failed file: the reason, that the credit was returned, and **Try again** only when `error.retryable`.
- [ ] Not enough credits: keep the chosen file and offer **Buy credits**.
- [ ] Another report is still being made: keep the chosen file and say so.
- [ ] A report removed after 180 days, and the removal date before that.
- [ ] A new layout: "Learning this layout", which can take about 5 minutes.
- [ ] Say "PDF or Excel", not only "PDF".
- [ ] Empty, loading, error and not-found states, and a phone layout, for every page.

## 4. Data and safety rules

`db/migrations/` is the exact database. Nobody but branch1 needs it.

- [x] Every request checks that the signed-in person owns the workspace. If not: `NOT_FOUND`.
- [x] Credits belong to the person, never to a workspace. They can never go below zero, even with two requests at once.
- [x] The same click or payment, received twice, counts once. Credit history is only added to.
- [x] Files are private. Downloads use links that end after a few minutes.
- [x] Statement passwords are sealed, readable only by the worker, and deleted after reading.

## 5. How the parts connect

`contracts/v2/` is the only truth for requests, statuses and errors.

```text
Browser (branch2, branch3) → API on Cloudflare (branch1) → Supabase (branch1) ← Python worker (branch1) → Analyser core
```

- The worker collects its own jobs and has no public address.
- Core code is changed only in `Analyser`, never copied. The worker uses it at one fixed version (`worker/ANALYSER_COMMIT`).
- Later, a push to `Analyser` opens a PR here that moves to the new version and runs the tests. Undo: go back to the previous version.

## 6. Who owns what

Nobody edits another person's files. `.github/owners.txt` is the exact list, and a check on every PR fails if a branch changes someone else's file.

| Path | Owner |
|---|---|
| `contracts/`, `api/`, `db/`, `worker/` | branch1 |
| The plan, `AGENTS.md`, `prompts/`, `scripts/`, `.github/`, everything not listed here | branch1 |
| `web/` shared parts: menu, page links, buttons, styles, package list | branch3 |
| `web/src/features/sign-in/`, `workspaces/`, `statements/`, `report/` | branch3 |
| `web/src/features/settings/`, `credits/`, `billing/`, `report-list/` | branch2 |
| `design/branch2/`, `docs/handoffs/branch2.md` | branch2 |
| `design/branch3/`, `docs/handoffs/branch3.md` | branch3 |

Need a change in someone else's file? Write a REQUEST in your own notes and tell that person.

## 7. Steps, and who waits for whom

A step can start when everything in "Waits for" is merged into `main`. Only branch1 ticks boxes here; everyone else reports DONE in their notes.

**Can start today:** 1F, and 3C with the new designs. Hari joins later; nobody waits for Hari until the launch check.

### branch1: Roshan

- [x] **1A Rules, prompts and file check.** Waits for: nothing.
- [x] **1B Contract.** Waits for: nothing.
  - Deliverable: `contracts/` with types, statuses, errors and invented sample data.
  - Accepted when: every state in section 3 and every error in section 5 has a sample.
- **1C Website starter.** Dropped: branch3 sets up the website in 3B.
- [x] **1D Database, workspaces, upload, credits, payments.** Waits for: 1B. Sign-in settings come at the end.
  - Deliverable: working API with private files and access checks.
  - Accepted when: tests show user B gets `NOT_FOUND` for everything user A owns.
- [x] **1E Worker.** Written and tested on this computer, not yet on the server. Waits for: 1D.
  - Deliverable: reads statements and makes reports from a fixed `Analyser` commit, and removes old files on time.
  - Accepted when: an invented statement gives a valid PDF, all core results map to the agreed statuses, and an interrupted job retries or fails clearly.
- [ ] **1F Bot lock and test address.** Waits for: 1E.
  - Deliverable: the API on a test address, and one heavy job at a time across the bot and Cloud.
  - Accepted when: the bot works normally while Cloud reads a long statement.
- [ ] **1G Real payments, sign-in, core updates.** Waits for: 1F, Razorpay test keys (Roshan).
  - Deliverable: a payment in Razorpay's test mode, sign-in switched on, and automatic core-update PRs.
  - Accepted when: a test payment adds its credits once, and a new person can sign up.

### branch3: Roshan's friend (now)

- [ ] **3A Fill the gaps in the designs.** Waits for: the design PDF (Roshan). Section 3 lists what is missing.
  - Deliverable: designs in `design/branch3/`, phone and desktop.
  - Accepted when: Roshan approves them.
- [ ] **3B Website setup and look.** Waits for: nothing.
  - Deliverable: `web/` with React, Vite and TypeScript, the menu, colours, type, shared parts, and a sample-data mode using `contracts/samples.ts`. Pages load by themselves from `web/src/features/*/page.tsx`, so Hari never edits a shared file.
  - Accepted when: a fresh clone starts using `web/README.md`, unbuilt pages show "Coming soon", no colours are written inside a feature folder, and text contrast and keyboard use are checked.
- [ ] **3C Build the designed screens on sample data.** Waits for: 3B.
  - Deliverable: every screen in section 3 except Billing and Settings, using `contracts/v2/`. The pages already built on version 1 move to version 2: a workspace shows reports, not single statements, and the Reports menu item goes away.
  - Accepted when: the whole flow can be clicked through, every status in `contracts/v2/samples.ts` can be shown, and nothing uses the old `contracts/types.ts`.
- [ ] **3D Connect to the real API.** Waits for: 3C, 1F.
  - Deliverable: the main flow working on the test address.
  - Accepted when: a person can sign in, upload a statement and download the report.

### branch2: Hari (later)

- [ ] **2A Design Settings.** Waits for: 3B. Billing is already designed.
  - Accepted when: Roshan approves it.
- [ ] **2B Settings page.** Waits for: 2A.
  - Deliverable: name, email, sign out, and delete account with a confirmation, on sample data.
  - Accepted when: loading, empty, error and normal states work on phone and desktop. The same applies to 2C.
- [ ] **2C Billing page.** Waits for: 3B.
  - Deliverable: credits left, buying, the result of a payment, and past payments. The price comes from `account.creditPricePaise`.
  - Accepted when: every payment status in `contracts/v2/samples.ts` can be shown.
- [ ] **2D Connect to the real API.** Waits for: 2B, 2C, and 1F. Paying waits for 1G.
  - Accepted when: a test payment adds its credits once, and the new balance shows.

### Everyone

- [ ] **Launch check.** Waits for: 1G, 2D, 3D.
  - Deliverable: Cloud policies published, repo private, backups working, full test on the live address.
  - Accepted when: a new user can sign in, buy credits, upload and download, and the Telegram bot is unaffected. Roshan signs off.

## 8. Git workflow

- `main`: always working. After this setup, changes arrive only by PR.
- `branch1`, `branch2`, `branch3`: one person each. Never push to someone else's.
- `contracts/` is the one source of truth for the API.

**First time** (use your own branch number)

```bash
git clone https://github.com/Roshan-R010/statementsense-app.git
cd statementsense-app
git switch branch3
```

**Every session**

```bash
git pull                          # your own branch
git fetch origin
git merge origin/main             # everyone's finished work
# work and test
bash scripts/check-owners.sh      # only your own files?
git add -A && git commit -m "Step 3A: what changed"
git push
```

**Rules**

1. Open a small PR into `main` for each finished step, or at least once each working day.
2. Another person reviews it. Roshan may merge if nobody else is available.
3. Use **Create a merge commit**. Never squash, rebase or force-push, and keep the branch afterwards.
4. Contract changes go first, in their own PR from branch1.
5. If a conflict still happens, stop. The file's owner decides.

**Handoff: paste into each PR**

```markdown
DONE: step 3A
Changes: what now works, in one to three lines
Tests: what I ran and the result; what I did not test
Next: who can start what
Requests or open questions: or none
```
