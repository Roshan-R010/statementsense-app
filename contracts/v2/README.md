# Contract, version 2

For the designs of 26 December 2026. What the website and backend send each other. Only branch1 edits this folder. Need a change? Write a REQUEST in your notes.

- `types.ts`: every shape, status, error and limit. **All money is in paise: 100 = ₹1.**
- `samples.ts`: invented data for every status and error. Build screens with it until step 1F gives a test address.

## What changed from version 1

- **1 credit = 1 statement = 1 report.** The report is made straight after reading. There is no "choose statements, then make report" step.
- A report has no id of its own: it belongs to its statement.
- Nobody has a workspace at first. Uploading on the main page makes one.
- Packs are gone: people buy any number of credits at `account.creditPricePaise` each.
- New: the numbers for the report page, and `months` for the Detailed view.

## Rules

- **Sign-in:** the website signs in through Supabase and sends `Authorization: Bearer <access token>` with every request. Never put a Supabase secret key in the website.
- **Failure:** status 4xx or 5xx, and an `ApiError`. Show its `message`.
- **Waiting:** while a status is in `WORKING`, ask again every 3 seconds, then every 10 seconds after one minute.
- **No percentages.** The backend knows the stage, not how much is left. Show "Reading transactions", then "Building summary".
- **Credits:** 1 is held when the file has arrived, charged when the report is ready, and returned if it fails or the statement is deleted before that.

## Requests

| Request | Send | Get back |
|---|---|---|
| `GET /api/account` | | `Account` |
| `DELETE /api/account` | | nothing |
| `GET /api/workspaces` | | `Workspace[]`, last opened first |
| `POST /api/workspaces` | `NameWorkspace` | `Workspace` |
| `GET /api/workspaces/:id` | | `Workspace`. Call it when the page opens: it sets "Opened today" |
| `PATCH /api/workspaces/:id` | `NameWorkspace` | `Workspace` |
| `DELETE /api/workspaces/:id` | | nothing. Its statements and reports go too: ask first |
| `GET /api/workspaces/:id/statements` | `?cursor=` | `Page<Statement>`, newest first |
| `POST /api/statements` | `StartUpload` | `StartedUpload` |
| `POST /api/statements/:id/uploaded` | | `Statement` |
| `GET /api/statements/:id` | | `Statement` |
| `POST /api/statements/:id/password` | `GivePassword` | `Statement` |
| `POST /api/statements/:id/retry` | | `Statement`. Only when `error.retryable` |
| `DELETE /api/statements/:id` | | nothing |
| `GET /api/statements/:id/report` | | `Report` |
| `GET /api/statements/:id/report/file` | | `ReportFile`: a link to the PDF, for a few minutes |
| `GET /api/credits` | `?cursor=` | `Page<CreditTransaction>` |
| `POST /api/payments` | `StartPayment` | `StartedPayment` |
| `GET /api/payments` | `?cursor=` | `Page<Payment>` |
| `GET /api/payments/:id` | | `Payment` |

## Main page: from file to report

1. Next to the upload box, show a dropdown: **New workspace** (chosen at first), then the names from `GET /api/workspaces`.
2. `POST /api/statements` with the file's name and size, and `workspaceId`: `null` for a new workspace, or the chosen id. Make a new random `requestKey` for each file chosen, and send the same one when repeating: ten clicks then make one report. Also switch the button off after the first click. With `null` the backend makes "Workspace 1", "Workspace 2" and so on.
3. Send the file itself to `uploadUrl` with `PUT`. Show the progress.
4. `POST /api/statements/:id/uploaded`. Now it is queued and 1 credit is held.
5. Open the workspace (`statement.workspaceId`), or stay and show the stage. The person can leave the page.
6. When the status is in `HAS_REPORT`, offer **Open report** and **Download**. The workspace name can be changed at any time.

**One report at a time.** While one is being made, in any workspace, steps 2 and 4, a password and a retry answer `REPORT_IN_PROGRESS`. Keep the chosen file and say so. A statement waiting for its password does not block. Starting a newer upload replaces an older one that never finished.

No credits: step 2 or 4 answers `INSUFFICIENT_CREDITS`. Offer **Buy credits**. After buying within 2 hours, repeat step 4: the file need not be sent again.

## Workspace page

- **Simple:** one row for each statement. **Detailed:** the same rows with `months` drawn on one shared time line. A month outside a statement's `months` gets the dotted line.
- The sentence at the top ("₹8,79,000 came in across 3 accounts") is made by the website from the rows: add up `moneyIn`; count different `bank` + `accountEnd`.

## Report page

`GET /api/statements/:id/report` has one part for each tab: `overview`, `cashflow`, `loansAndReturns`, `parties`, `checks`. The red box is `statement.problem`; **Show entry** opens `problem.places`. For kind `check`, never use the word suspicious.

After 30 days the status is `removed`: the PDF and all its numbers are gone. Only the file name, bank, dates and entry count stay.

## Buying credits

1. `POST /api/payments` with the number of credits and a new random `requestKey`.
2. Send the browser to `checkoutUrl` (Razorpay's own page).
3. Razorpay sends the person back to `/billing?payment=<id>`. Ask `GET /api/payments/:id` until it is not `pending`, then load the account again. Never add credits in the website.
