# StatementSense Cloud: build plan

Working checklist for two people. Last updated 26 December 2026.

| Person | Agent | Branch | Area |
|---|---|---|---|
| Roshan | Claude | `roshan` | Backend: sign-in, data, credits, billing, automation connection, shared files |
| Hari | Codex | `hari` | Frontend: screens, components, responsive behaviour, UI states |

How to read the labels:

- **Verified**: seen in the `Analyser` code on 26 December 2026 (branch `work-branch`, commit `a3597e4`).
- **Recommendation**: a suggestion. Not agreed until ticked in section 2.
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

- Separate customers, payments, databases and servers. No account linking.
- A Telegram plan gives no Cloud access. Cloud credits do not work in Telegram.
- Only the core code is shared: reading statements and making reports. It is changed only in the `Analyser` repo.

**What exists today**

- [x] Verified: the live automation is a Telegram bot written in Python. **It has no web API.** No Cloud integration exists.
- [x] Verified: the core has two entry points in `analyser/service.py`: `read_file` (one statement) and `make_report` (one PDF from one or more read statements). It does not depend on the Telegram code.
- [x] Verified: the bot has its own plans, teams and Razorpay payment links. Cloud does not reuse its customer data.

## 2. Decisions needed before implementation

Tick a line when both people agree. If the decision changes, edit the line in the same PR.

- [ ] **What one credit pays for.** Roshan agreed 26 Dec 2026, Hari to confirm: one delivered report, made from up to 6 statements of one person or business. Verified: the bot also counts delivered reports and allows 6 statements in each.
- [ ] **When a credit is charged.** Roshan agreed 26 Dec 2026, Hari to confirm: hold 1 credit when the user starts a report, charge it when the PDF is ready, and release it if the report fails.
- [ ] **Credits needed to upload.** Roshan agreed 26 Dec 2026, Hari to confirm: uploading is free but needs at least 1 available credit, plus a daily reading limit. Reading can cost us money before any report exists. Verified: the core can spend up to ₹35 on AI for one difficult statement.
- [ ] **Refunds.** Recommendation: failed reports release the credit automatically. Money refunds follow a written policy. If money is refunded, remove the matching unused credits.
- [ ] **Several statements in one report.** Roshan agreed 26 Dec 2026, Hari to confirm: yes, up to 6, chosen from one workspace. Verified: the core joins statements of the same account and keeps different accounts separate.
- [ ] **File types.** Recommendation: PDF, XLSX and XLS. Not CSV. Verified: these are the types the bot accepts, and locked PDFs work with a password.
- [ ] **File size.** Recommendation: 20 MB each. The bot's 20 MB limit comes from Telegram, not from the core, so test larger files before raising it.
- [ ] **Uploaded file retention.** Recommendation: delete each statement file 24 hours after upload, or sooner if the user deletes it.
- [ ] **Report retention.** Recommendation: keep reports until the user deletes them, for 12 months at most. Show the removal date.
- [ ] **How credits are bought.** Roshan agreed 26 Dec 2026, Hari to confirm: one-time credit packs through Razorpay, with no automatic renewal. Add credits only after the server verifies the payment. Pack sizes, prices, taxes and expiry are still open.
- [ ] **Free credits for new users.** Roshan agreed 26 Dec 2026, Hari to confirm: 1 free credit.
- [ ] **Staff access to statements.** Roshan agreed 26 Dec 2026, Hari to confirm: no staff access by default. The user can choose "Send to support" on a failed statement. Verified: the bot does send difficult statements to its owner, so this must be a deliberate choice for Cloud.
- [ ] **Policies.** Recommendation: publish Cloud's own privacy policy, terms and refund policy before real customers upload anything. The bot's policies do not cover saved reports.
- [ ] **Technology.** Recommendation: one Next.js and TypeScript app, Postgres, private file storage, and a separate Python worker for the core.
- [ ] **Hosting.** Recommendation: run the worker on a different server from the live bot, so neither slows the other.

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

**Nothing in this section exists yet.** The operations below are proposed. In milestone M1, Roshan turns them into `contracts/`, and both people approve it. From then on, `contracts/` is the source of truth and this section is only background.

### How the parts connect

```text
Browser (Hari) → Cloud API (Roshan) → job queue (Roshan) → Python worker (Roshan) → Analyser core
```

The browser never talks to the worker. The worker has no public address.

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

- [ ] `contracts/` must include one sample for every status and every error code, so Hari can build each state without the backend.

### Questions for the automation owner

- [ ] How will the worker keep a read statement until the report is made? The core passes it in memory, so the worker must save it safely or read the file again.
- [ ] How many statements can be read at once on one server? The bot reads one at a time.
- [ ] What are the real reading and report times for short, long and new-format statements?
- [ ] Should Cloud use the AI self-fix from day one, and with what daily spending limit?
- [ ] The self-fix runs generated code in a closed box that relies on Linux. Does it work on the chosen host?
- [ ] Which `Analyser` branch is the release branch? `main` is 46 commits behind `work-branch`.
- [ ] Can the core be installed as a package? It has no packaging setup today, and it needs Chromium to make PDFs.

### How core changes reach Cloud (proposed)

1. Change the core only in `Analyser`. Never copy its code here.
2. The worker installs `Analyser` at one fixed commit.
3. A push to the release branch opens an automatic PR here that moves to the new commit and runs the worker tests.
4. Roshan merges it and Cloud is redeployed. To undo it, go back to the previous commit.
5. If a change adds a status or field users can see, update `contracts/` first.

## 6. Who owns what

Only the owner edits a file. The other person reviews it and asks for changes in a PR comment or handoff note. Folders are proposed and are created in M1.

| Path | Owner |
|---|---|
| `src/app/**` pages, layouts, loading and error files, except `src/app/api/**` | Hari |
| `src/components/**`, `src/features/**`, `src/styles/**`, `public/**` | Hari |
| `src/lib/client/**` (calls the API, or sample data) | Hari |
| `tests/ui/**` | Hari |
| `src/app/api/**`, `src/server/**` (sign-in, access checks, credits, billing) | Roshan |
| `db/**` (schema and migrations) | Roshan |
| `worker/**` (Python service around the core) | Roshan |
| `tests/server/**` | Roshan |
| `contracts/**` (types, statuses, errors, sample data) | Roshan |
| `package.json`, lockfile, all config files, `.env.example`, `.github/**` | Roshan |
| `FRONTEND_BUILD_PLAN.md`, `README.md`, `CLAUDE.md`, `AGENTS.md`, `.gitignore` | Roshan |
| `docs/handoffs/roshan.md` | Roshan |
| `docs/handoffs/hari.md` | Hari |

- Hari needs a new package? Ask Roshan, who adds it in its own small PR.
- Hari finished a task? Put it in the PR description. Roshan ticks the checklist in this file.
- Neither agent reformats, renames or "tidies" files it does not own.

## 7. Milestones

Work in this order. Tasks in the same milestone can run at the same time unless a dependency says otherwise.

### M1. Agree and set up

- [ ] **1.1 Settle the first decisions.** Owner: both. Depends on: nothing.
  - Deliverable: credit, statement count, file type, retention and technology lines ticked in section 2.
  - Accepted when: no M2 task depends on an open decision.
- [ ] **1.2 App skeleton.** Owner: Roshan. Depends on: 1.1.
  - Deliverable: empty Next.js app, the folders in section 6, tests, and automatic checks on each PR.
  - Accepted when: a fresh clone installs, starts, and passes checks using only the README.
- [ ] **1.3 Contract, version 1.** Owner: Roshan. Reviewer: Hari. Depends on: 1.1.
  - Deliverable: `contracts/` with types, statuses, errors and sample data for the M2 flow.
  - Accepted when: Hari approves the PR and every M2 state has a sample.

### M2. One complete upload-to-report flow

One user, one workspace, one statement, one report. No payments.

- [ ] **2.1 Flow screens on sample data.** Owner: Hari. Depends on: 1.2, 1.3.
  - Deliverable: sign-in, workspace list, new workspace, upload, status and report screens, unthemed.
  - Accepted when: the whole flow can be clicked through on phone and desktop, and every statement state in section 3 can be shown.
- [ ] **2.2 Google sign-in, workspaces and database.** Owner: Roshan. Depends on: 1.2, 1.3.
  - Deliverable: sign-in, sessions, user and workspace storage, access checks.
  - Accepted when: tests show that user B gets `NOT_FOUND` for everything user A owns.
- [ ] **2.3 Worker around the core.** Owner: Roshan. Depends on: 1.3 and the section 5 questions.
  - Deliverable: a worker that reads a statement and makes a report from a fixed `Analyser` commit.
  - Accepted when: an invented statement gives a valid PDF, and locked, unreadable and suspicious cases give the agreed status.
- [ ] **2.4 Upload, jobs and download.** Owner: Roshan. Depends on: 2.2, 2.3.
  - Deliverable: private upload, job queue, status and short-lived download links.
  - Accepted when: a job survives a server restart, and an interrupted job retries or fails clearly.
- [ ] **2.5 Join the two halves.** Owner: Hari. Support: Roshan. Depends on: 2.1, 2.4.
  - Deliverable: the screens use the real API. Sample data stays available for tests.
  - Accepted when: both people complete sign-in to PDF download on a test site.

### M3. Full workspaces and reports

- [ ] **3.1 Workspace and report screens.** Owner: Hari. Depends on: 2.5.
  - Deliverable: overview, statement list with selection, workspace reports and all reports.
  - Accepted when: empty, loading, failure and long-list states work on phone and desktop.
- [ ] **3.2 Several statements, rename, delete and retention.** Owner: Roshan. Depends on: 2.4.
  - Deliverable: reports from up to 6 statements, deletion, and timed file removal.
  - Accepted when: tests show expired and deleted files can no longer be downloaded.

### M4. Credits

- [ ] **4.1 Credit records and rules.** Owner: Roshan. Depends on: 2.4.
  - Deliverable: hold, charge, release, balance and history.
  - Accepted when: tests pass for two requests at once, a repeated request, a failed report and a zero balance.
- [ ] **4.2 Credit screens.** Owner: Hari. Depends on: the credit part of the contract. Can start on sample data.
  - Deliverable: balance, history, "Uses 1 credit" confirmation and not-enough-credits state.
  - Accepted when: running out of credits never loses the user's files or selection.

### M5. Billing

- [ ] **5.1 Razorpay for Cloud.** Owner: Roshan. Depends on: 4.1, prices agreed.
  - Deliverable: credit packs, payment start, verified payment events and refunds, in test mode first.
  - Accepted when: repeated, late, failed and fake payment events never add wrong credits.
- [ ] **5.2 Billing screens.** Owner: Hari. Depends on: the billing part of the contract.
  - Deliverable: packs, payment result, past payments and receipts.
  - Accepted when: all payment states work, including closing the browser halfway through.

### M6. Settings, theme and launch

- [ ] **6.1 Settings screens.** Owner: Hari. Depends on: 3.1.
  - Deliverable: profile, sign out, and delete data or account with confirmation.
  - Accepted when: the screen says exactly what is deleted and what must be kept.
- [ ] **6.2 Account deletion and core updates.** Owner: Roshan. Depends on: 3.2.
  - Deliverable: working deletion, and the automatic core-update PR from section 5.
  - Accepted when: deletion is tested end to end, and one real `Analyser` change arrives by PR.
- [ ] **6.3 Theme.** Owner: Hari. Depends on: a theme decision by both.
  - Deliverable: the chosen theme applied through shared style values.
  - Accepted when: no screen has its own hard-coded colours, and text contrast and keyboard use are checked.
- [ ] **6.4 Launch check.** Owner: both; Roshan signs off. Depends on: everything above.
  - Deliverable: Cloud policies published, access and payment tests repeated, backups and error alerts working.
  - Accepted when: a new user can sign in, buy, upload and download on the live site, and the Telegram bot is unaffected.

## 8. Git workflow

**Branches**

- `main`: always working. Changes arrive only by PR.
- `roshan`: Roshan and Claude only.
- `hari`: Hari and Codex only.

**First time (Hari)**

```bash
git clone https://github.com/Roshan-R010/statementsense-app.git
cd statementsense-app
git switch hari
```

**Every work session**

```bash
git switch hari            # Roshan uses: git switch roshan
git pull                   # your own branch
git fetch origin
git merge origin/main      # bring in the other person's merged work
# work, test, commit
git push
```

**Rules**

1. Edit only files you own (section 6).
2. Open a small PR into `main` at least once each working day. One PR covers one task or part of a task.
3. The other person reviews it. The owner of the files makes any changes.
4. Use **Create a merge commit**. Do not squash or rebase: both branches stay in use, and squashing causes repeat conflicts.
5. Do not delete `roshan` or `hari` after merging.
6. After any merge, both people merge `main` into their branch before continuing.
7. Contract changes go first, in their own PR, approved by both. Build on them only after they are merged.
8. If a conflict still happens, the file's owner decides the result. Never force-push.
9. Never commit statements, reports, passwords, `.env` files or keys.

These rules make conflicts very unlikely. They cannot rule them out completely.

**Handoff: paste into each PR**

```markdown
Task: 2.1
Changes: what now works, in one to three lines
Contract: unchanged / changed in PR #
Tests: what I ran and the result; what I did not test
Needs from the other person: requests, packages, or none
Open questions: or none
```

If work stops without a PR, put the same note in your own file in `docs/handoffs/`.
