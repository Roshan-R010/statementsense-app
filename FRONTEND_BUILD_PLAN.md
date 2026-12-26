# StatementSense Cloud: build plan

Working checklist for three people. Last updated 26 December 2026.

| Person | Agent | Branch | Area |
|---|---|---|---|
| Roshan | Claude | `branch1` | Backend, contract, and the website starter |
| Hari | Codex | `branch2` | Frontend: overall look, sign-in, workspaces, statements, one report |
| Roshan's friend | To be confirmed | `branch3` | Frontend: settings, credits, billing, all reports |

How to read the labels:

- **Verified**: seen in the `Analyser` code on 26 December 2026 (branch `work-branch`, commit `a3597e4`).
- **Recommendation**: a suggestion. Follow it unless Roshan changes it.
- **Question**: needs an answer from the automation owner (Roshan).
- **Proposed**: a design for something that does not exist yet.

## 1. Confirmed scope and exclusions

**In scope**

- Sign in with Google. Each Google account has its own StatementSense Cloud account.
- Credits belong to the account and are shared across all its workspaces.
- A user can create many personal workspaces, such as "Personal finances" or "Business expenses".
- Statements and their reports belong to one workspace.
- Main flow: sign in → create or open a workspace → upload a statement → see its status → view or download the report.
- Account pages: credit balance, credit history, billing, and reports across all workspaces.

**Out of scope**

- Shared workspaces, team members, invitations and roles.
- Chat: no chat screens, chat APIs or "ask about statements" features. On hold.
- Final theme, colours, typography and visual style. Not chosen. The reference images guide organisation and navigation only.
- The Telegram bot. It is a separate product.

**Cloud and Telegram are separate**

- Separate customers, payments and databases. No account linking. They share one server for heavy work, but run as separate programs.
- A Telegram plan gives no Cloud access. Cloud credits do not work in Telegram.
- Only the core code is shared: reading statements and making reports. It is changed only in the `Analyser` repo.

**What exists today**

- [x] Verified: the live automation is a Telegram bot written in Python. **It has no web API.** No Cloud integration exists.
- [x] Verified: the core has two entry points in `analyser/service.py`: `read_file` (one statement) and `make_report` (one PDF from one or more read statements). It does not depend on the Telegram code.
- [x] Verified: the bot has its own plans, teams and Razorpay payment links. Cloud does not reuse its customer data.

## 2. Decisions needed before implementation

A ticked line is decided by Roshan. For an unticked line, follow the recommendation until Roshan changes it.

- [x] **What one credit pays for.** Decided 26 Dec 2026: one delivered report, made from up to 6 statements of one person or business. Verified: the bot also counts delivered reports and allows 6 statements in each.
- [x] **When a credit is charged.** Decided 26 Dec 2026: hold 1 credit when the user starts a report, charge it when the PDF is ready, and release it if the report fails.
- [x] **Credits needed to upload.** Decided 26 Dec 2026: uploading is free but needs at least 1 available credit, plus a daily reading limit. Reading can cost us money before any report exists. Verified: the core can spend up to ₹35 on AI for one difficult statement.
- [ ] **Refunds.** Recommendation: failed reports release the credit automatically. Money refunds follow a written policy. If money is refunded, remove the matching unused credits.
- [x] **Several statements in one report.** Decided 26 Dec 2026: yes, up to 6, chosen from one workspace. Verified: the core joins statements of the same account and keeps different accounts separate.
- [ ] **File types.** Recommendation: PDF, XLSX and XLS. Not CSV. Verified: these are the types the bot accepts, and locked PDFs work with a password.
- [ ] **File size.** Recommendation: 20 MB each. The bot's 20 MB limit comes from Telegram, not from the core, so test larger files before raising it.
- [ ] **Uploaded file retention.** Recommendation: delete each statement file 24 hours after upload, or sooner if the user deletes it.
- [x] **Report retention.** Decided 26 Dec 2026: keep reports for 30 days, or less if the user deletes them. Show the removal date.
- [x] **How credits are bought.** Decided 26 Dec 2026: one-time credit packs through Razorpay, with no automatic renewal. Add credits only after the server verifies the payment. Pack sizes, prices, taxes and expiry are still open.
- [x] **Free credits for new users.** Decided 26 Dec 2026: 1 free credit.
- [x] **Staff access to statements.** Decided 26 Dec 2026: no staff access by default. The user can choose "Send to support" on a failed statement. Verified: the bot does send difficult statements to its owner, so this must be a deliberate choice for Cloud.
- [ ] **Policies.** Recommendation: publish Cloud's own privacy policy, terms and refund policy before real customers upload anything. The bot's policies do not cover saved reports.
- [ ] **Technology.** Recommendation: React with Vite and TypeScript for the website, Supabase for Google sign-in, database and private files, and a Python worker for the core.
- [x] **Hosting.** Decided 26 Dec 2026: no new server. The website and API run on Cloudflare's free plan. The worker runs on the Telegram bot's server under its own Linux user, with a memory limit and lower priority than the bot. One heavy job runs at a time across both products.

## 3. Screens and user flows

Paths are proposed. **Main navigation:** Workspaces, Reports, Credits, Billing, Settings. **Inside a workspace:** Overview, Statements, Reports.

| Screen | Path | Main action | Must show |
|---|---|---|---|
| Sign in | `/sign-in` | Continue with Google | Links to terms and privacy; cancelled or failed sign-in |
| Workspace list | `/workspaces` | New workspace | Name, statement and report counts, last activity |
| New workspace dialog | on the list | Create | Name field, validation, saving state |
| Workspace overview | `/workspaces/:id` | Upload statement | Recent statements and reports, jobs in progress |
| Statements | `/workspaces/:id/statements` | Upload or make report | Status of each file, selection of up to 6 |
| Workspace reports | `/workspaces/:id/reports` | Open report | Reports in this workspace |
| Report | `/reports/:id` | Download PDF | PDF view, source statements, warnings, removal date |
| All reports | `/reports` | Open report | Reports across workspaces, with workspace name and filter |
| Credits | `/credits` | Buy credits | Available, held, and the full history |
| Billing | `/billing` | Buy a pack | Packs, payment state, past payments and receipts |
| Settings | `/settings` | Save | Google profile, sign out, delete data or account |

**Main flow**

1. Sign in. A new user sees an empty workspace list with one action: create a workspace.
2. Open the workspace and upload one or more files.
3. Each file is read separately. If one is locked, ask for its password on that row.
4. Select the readable statements and choose **Make report**. Show "Uses 1 credit" before confirming.
5. Show progress. The user can leave the page and come back.
6. Open or download the report. The credit is now charged.

**States every screen needs**

- [ ] **Empty:** say what belongs here and give one action.
- [ ] **Loading:** keep the layout stable. Do not show zero balances or empty lists while loading.
- [ ] **Failure:** say what happened and what to do next. Offer retry only when it can help.
- [ ] **Not found or not yours:** show the same page for both.
- [ ] **Signed out:** go to sign-in, then return to the same page.

**Statement states**

| State | What the user sees | Can go in a report |
|---|---|---|
| Uploading | Progress and cancel | No |
| Queued / reading | "Reading your statement"; safe to leave the page | No |
| New format | "Learning this layout"; it can take about 5 minutes | No |
| Needs password | Password field for this file; wrong-password message | No |
| Ready | Bank, period and number of entries | Yes |
| Ready, please check | Pages to check by hand. Never call this suspicious | Yes |
| Does not add up | Marked SUSPICIOUS, with the core's own message | Yes |
| Not supported / unreadable | Reason and next step. No credit used | No |
| File removed | Statement details stay; upload again to make another report | No |

**Report and credit states**

- [ ] Report queued, being made, ready, failed (credit released), or removed.
- [ ] **Not enough credits:** keep the uploaded files and the selection. Show the balance and a **Buy credits** action, then return to the same selection.
- [ ] Payment pending, successful, failed or cancelled. Show new credits only after the server confirms them.

## 4. Data model

```mermaid
erDiagram
    USER ||--o{ WORKSPACE : owns
    USER ||--o{ CREDIT_TRANSACTION : has
    USER ||--o{ PAYMENT : makes
    WORKSPACE ||--o{ STATEMENT : contains
    WORKSPACE ||--o{ REPORT : contains
    STATEMENT ||--o{ ANALYSIS_JOB : "is read by"
    REPORT ||--o{ ANALYSIS_JOB : "is made by"
    STATEMENT }o--o{ REPORT : "is used in"
    REPORT ||--o{ CREDIT_TRANSACTION : "holds, charges or releases"
    PAYMENT ||--o{ CREDIT_TRANSACTION : adds
```

| Record | Key fields |
|---|---|
| User | id, Google account id (unique), email, name |
| Workspace | id, **owner user id**, name, created, deleted |
| Statement | id, workspace id, file name, private storage key, status, bank, period, entry count, message, file removal time |
| Analysis job | id, type (`read_statement` or `make_report`), statement id or report id, status, attempt, error code, core version, times |
| Report | id, workspace id, status, summary, private storage key, removal time |
| Report statement | report id, statement id |
| Credit transaction | id, **user id**, type (`purchase`, `grant`, `hold`, `release`, `charge`, `refund`), amount, report id or payment id, unique operation key |
| Payment | id, user id, Razorpay ids (unique), amount in paise, status |

**Rules**

- [ ] Credits belong to the user. A workspace never has its own balance.
- [ ] Every workspace, statement, job and report request checks on the server that the signed-in user owns the workspace. If not, return `NOT_FOUND`.
- [ ] A report can only use statements from its own workspace.
- [ ] Credit history is only added to, never edited. Available credits can never go below zero, even with two requests at once.
- [ ] The same request or payment event, received twice, changes credits once.
- [ ] Store files privately. Downloads use short-lived links made after an ownership check.
- [ ] Never store or log statement passwords. Keep them only as long as reading needs them.

## 5. Integration contract

**Nothing in this section exists yet.** The operations below are proposed. In step 1B, Roshan turns them into `contracts/`. From then on, `contracts/` is the source of truth and this section is only background.

### How the parts connect

```text
Browser (branch2, branch3) → API on Cloudflare (branch1) → Supabase (branch1) ← Python worker (branch1) → Analyser core
```

The browser never talks to the worker. The worker collects its own jobs and has no public address.

### What the core gives today (verified)

- `read_file` returns one of: `ok`, `suspicious`, `check`, `needs_password`, `wrong_password`, `unreadable`, `rejected`. It also returns a plain-language message.
- `ok`, `suspicious` and `check` can go into a report.
- `make_report` returns the PDF file, a text summary, and whether all checks passed. The summary uses Telegram formatting, so the worker must convert it to plain text.
- The core gives no percentage progress. Show named stages, not a made-up percentage.

### Operations the frontend needs (proposed)

| Operation | Send | Receive |
|---|---|---|
| Get my account | nothing | user, available and held credits |
| List, create, rename or delete workspaces | name | workspace |
| Upload a statement | workspace id, file | statement with status `queued` |
| List or get statements | workspace id | statements |
| Give a password | statement id, password | statement with status `queued` |
| Retry or delete a statement | statement id | statement, or confirmation |
| Make a report | workspace id, 1 to 6 statement ids, request key | report with status `queued` |
| List or get reports | workspace id, or none for all | reports |
| Get or delete a report file | report id | short-lived link, or confirmation |
| Credit history | page cursor | credit transactions |
| List packs, start payment, get payment | pack id | payment status |

For status, the frontend asks again every 3 seconds, then every 10 seconds after one minute. It stops when the work finishes. (Recommendation)

### Statuses (proposed)

| Item | Statuses |
|---|---|
| Statement | `queued`, `reading`, `learning_format`, `needs_password`, `ready`, `ready_check`, `ready_suspicious`, `failed`, `file_removed` |
| Report | `queued`, `making`, `ready`, `failed`, `removed` |
| Payment | `pending`, `paid`, `failed`, `cancelled`, `refunded` |

Core to Cloud: `ok` → `ready`; `check` → `ready_check`; `suspicious` → `ready_suspicious`; `needs_password` and `wrong_password` → `needs_password`; `unreadable` and `rejected` → `failed`.

### Errors (proposed)

Every error has a `code`, a `message` that is safe to show, and `retryable`.

| Code | When |
|---|---|
| `NOT_SIGNED_IN` | The session is missing or has ended |
| `NOT_FOUND` | It does not exist or belongs to someone else |
| `INVALID_INPUT` | For example, an empty workspace name |
| `FILE_TYPE_NOT_SUPPORTED`, `FILE_TOO_LARGE` | The upload is refused |
| `WRONG_PASSWORD`, `TOO_MANY_PASSWORD_TRIES` | A locked statement |
| `STATEMENT_UNREADABLE`, `FORMAT_NOT_SUPPORTED` | Reading failed |
| `STATEMENT_NOT_READY` | A chosen statement cannot go in a report |
| `INSUFFICIENT_CREDITS` | Fewer than 1 credit available |
| `RATE_LIMITED` | Too many requests or readings |
| `REPORT_FAILED`, `SERVICE_UNAVAILABLE` | Our problem; no credit charged |

### Sample data

All values are invented. Never use a real statement as sample data.

```json
{
  "account": { "id": "usr_1", "name": "Asha Example", "credits": { "available": 4, "held": 1 } },
  "workspace": { "id": "wsp_1", "name": "Business expenses", "statementCount": 2, "reportCount": 1 },
  "statement": {
    "id": "stm_1", "workspaceId": "wsp_1", "fileName": "october.pdf", "status": "ready",
    "bank": "HDFC", "periodFrom": "2026-10-01", "periodTo": "2026-10-31", "entryCount": 184,
    "message": "Every balance adds up.", "error": null, "fileRemovedAt": "2026-12-27T10:00:00Z"
  },
  "report": {
    "id": "rpt_1", "workspaceId": "wsp_1", "statementIds": ["stm_1"], "status": "making",
    "summary": null, "error": null, "createdAt": "2026-12-26T10:05:00Z"
  },
  "error": { "code": "INSUFFICIENT_CREDITS", "message": "You need 1 credit to make this report.", "retryable": false }
}
```

- [ ] `contracts/` must include one sample for every status and every error code, so branch2 and branch3 can build each state without the backend.

### Questions for the automation owner

- [ ] How will the worker keep a read statement until the report is made? The core passes it in memory, so the worker must save it safely or read the file again.
- [x] How many statements can be read at once on one server? One, shared with the Telegram bot. The server has 2 processors and 1.9 GB of memory.
- [ ] What are the real reading and report times for short, long and new-format statements?
- [ ] Should Cloud use the AI self-fix from day one, and with what daily spending limit?
- [ ] The self-fix runs generated code in a closed box that relies on Linux. Does it still work under the worker's own user and memory limit?
- [ ] Which `Analyser` branch is the release branch? `main` is 46 commits behind `work-branch`.
- [ ] Can the core be installed as a package? It has no packaging setup today, and it needs Chromium to make PDFs.

### How core changes reach Cloud (proposed)

1. Change the core only in `Analyser`. Never copy its code here.
2. The worker installs `Analyser` at one fixed commit.
3. A push to the release branch opens an automatic PR here that moves to the new commit and runs the worker tests.
4. Roshan merges it and Cloud is redeployed. To undo it, go back to the previous commit.
5. If a change adds a status or field users can see, update `contracts/` first.

## 6. Who owns what

Nobody edits another person's files. `.github/owners.txt` is the exact list, and a check on every PR fails if a branch changes someone else's file.

| Path | Owner |
|---|---|
| `contracts/`, `api/`, `db/`, `worker/` | branch1 |
| The plan, `AGENTS.md`, `prompts/`, `scripts/`, `.github/`, everything not listed here | branch1 |
| `web/` shared parts: menu, page links, buttons, styles, package list | branch1 until step 1C is merged, then branch2 |
| `web/src/features/sign-in/`, `workspaces/`, `statements/`, `report/` | branch2 |
| `web/src/features/settings/`, `credits/`, `billing/`, `report-list/` | branch3 |
| `design/branch2/`, `docs/handoffs/branch2.md` | branch2 |
| `design/branch3/`, `docs/handoffs/branch3.md` | branch3 |

Need a change in someone else's file? Write a REQUEST in your own notes and tell that person.

## 7. Steps, and who waits for whom

A step can start when everything in "Waits for" is merged into `main`. Only branch1 ticks boxes here; everyone else reports DONE in their notes.

**Can start today:** 1B, 2A and 3A.

### branch1: Roshan

- [x] **1A Rules, prompts and file check.** Waits for: nothing.
- [ ] **1B Contract.** Waits for: nothing.
  - Deliverable: `contracts/` with types, statuses, errors and invented sample data.
  - Accepted when: every state in section 3 and every error in section 5 has a sample.
- [ ] **1C Website starter.** Waits for: 1B.
  - Deliverable: `web/` that runs, with a menu, links to every page, plain shared parts and a sample-data mode.
  - Accepted when: a fresh clone starts using only the README, every page link opens ("Coming soon" until its owner builds it), and a page appears by itself when its owner adds `page.tsx` to their feature folder, with no shared file to edit. `web/` then passes to branch2.
- [ ] **1D Sign-in, database, workspaces, upload.** Waits for: 1B, Supabase project (Roshan).
  - Deliverable: working API with private files and access checks.
  - Accepted when: tests show user B gets `NOT_FOUND` for everything user A owns.
- [ ] **1E Worker.** Waits for: 1D.
  - Deliverable: reads statements and makes reports from a fixed `Analyser` commit, and removes old files on time.
  - Accepted when: an invented statement gives a valid PDF, all core results map to the agreed statuses, and an interrupted job retries or fails clearly.
- [ ] **1F Bot lock and test address.** Waits for: 1E.
  - Deliverable: the API on a test address, and one heavy job at a time across the bot and Cloud.
  - Accepted when: the bot works normally while Cloud reads a long statement.
- [ ] **1G Credits, Razorpay, account deletion, core updates.** Waits for: 1F, credit prices (Roshan).
  - Deliverable: credit rules from section 4, payments in test mode, deletion, and automatic core-update PRs.
  - Accepted when: tests pass for two requests at once, repeated and fake payment events, failed reports and zero balance.

### branch2: Hari

- [ ] **2A Design the look and main screens.** Waits for: nothing.
  - Deliverable: designs in `design/branch2/`, phone and desktop, with every statement state.
  - Accepted when: Roshan approves them.
- [ ] **2B Build the look into the shared parts.** Waits for: 2A approved, 1C.
  - Deliverable: colours, type and shared parts in `web/`.
  - Accepted when: no colours are written inside a feature folder, and text contrast and keyboard use are checked.
- [ ] **2C Build the main screens on sample data.** Waits for: 2B.
  - Deliverable: sign-in, workspaces, upload, statements and one report.
  - Accepted when: the whole flow can be clicked through, and every state in section 3 can be shown.
- [ ] **2D Connect to the real API.** Waits for: 2C, 1F.
  - Deliverable: the main flow working on the test address.
  - Accepted when: a person can sign in, upload a statement and download the report.

### branch3: Roshan's friend

- [ ] **3A Simple layouts for four pages.** Waits for: nothing.
  - Deliverable: grey layouts in `design/branch3/` for Settings, Credits, Billing and All reports.
  - Accepted when: Roshan approves them.
- [ ] **3B Settings page.** Waits for: 3A approved, 1C.
  - Deliverable: profile, sign out, and delete account with a confirmation, on sample data.
  - Accepted when: loading, empty, error and normal states work on phone and desktop. The same applies to 3C, 3D and 3E.
- [ ] **3C Credits page.** Waits for: 3B.
  - Deliverable: balance, credits on hold and history.
  - Accepted when: every credit transaction type in section 4 has clear wording.
- [ ] **3D Billing page.** Waits for: 3C.
  - Deliverable: packs, payment result and past payments.
  - Accepted when: all payment statuses in section 5 can be shown.
- [ ] **3E All reports page.** Waits for: 3D.
  - Deliverable: reports from every workspace, with a workspace filter.
  - Accepted when: long lists and removed reports display correctly.
- [ ] **3F Apply Hari's look.** Waits for: 3E, 2B.
  - Deliverable: the four pages using the shared look.
  - Accepted when: Hari agrees they match the main screens.
- [ ] **3G Connect to the real API.** Waits for: 3F; 1F for Settings and All reports; 1G for account deletion, Credits and Billing.
  - Deliverable: the four pages using real data.
  - Accepted when: a test payment adds credits once, and the new balance shows.

### Everyone

- [ ] **Launch check.** Waits for: 1G, 2D, 3G.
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
