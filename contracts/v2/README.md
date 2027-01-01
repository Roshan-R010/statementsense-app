# Contract, version 2

For the designs of 26 December 2026. What the website and backend send each other. Only branch1 edits this folder. Need a change? Write a REQUEST in your notes.

- `types.ts`: every shape, status, error and limit. **All money is in paise: 100 = ₹1.**
- `samples.ts`: invented data for every status and error. Build screens with it until step 1F gives a test address.

## What changed from version 1

- **1 credit = 1 report, made from 1 to 6 statement files of one bank.** The files are chosen together on the main page. If one fails, all fail and the credit comes back.
- The report is made straight after reading. There is no separate list of statements to pick from: a workspace holds reports.
- Nobody has a workspace at first. Uploading on the main page makes one.
- People buy single reports, as many as they like in one payment (`count`), or a plan of 20, 50 or 100, all for 30 days: `PLANS`.
- New: the numbers for the report page, and `months` for the Detailed view.

## Rules

- **Sign-in:** the website signs in through Supabase and sends `Authorization: Bearer <access token>` with every request. Never put a Supabase secret key in the website.
- **Failure:** status 4xx or 5xx, and an `ApiError`. Show its `message`.
- **Waiting:** while a status is in `WORKING`, ask again every 3 seconds, then every 10 seconds after one minute.
- **No percentages.** The backend knows the stage, not how much is left. Show "Reading transactions", then "Building summary".
- **30 days:** everything bought ends 30 days after it is paid, also a single report. A plan bought while one runs: a new 30 days start and the unused ones move into it. A single report never makes a plan longer. What ends first is used first, and credits we gave (`grant`) never end. A new account has no free credit for now. Nothing renews by itself.
- **Credits:** 1 is held when the file has arrived, charged when the report is ready, and returned if it fails or it is deleted before that.

## Sign-in

`sign-in.ts` is ready and **switched off**: every page opens without signing in. Do not switch it on until Roshan says so. Google already works in Supabase.

Connecting it, in step 3D:

1. In `web/`: `npm install @supabase/supabase-js`.
2. Make it once:

   ```ts
   import { createClient } from '@supabase/supabase-js'
   const signIn = createSignIn({ on: import.meta.env.VITE_SIGN_IN === 'on', url: import.meta.env.VITE_SUPABASE_URL,
     key: import.meta.env.VITE_SUPABASE_KEY, createClient })
   ```

3. When the website opens: `await signIn.person()` is who is signed in, or `null`: show `/sign-in`. It throws `NotReachable` when that cannot be checked now, for example without internet: they are still signed in, so say "try again", never "sign in". `signIn.onChange` tells about signing in and out, also in another tab.
4. **Continue with Google** calls `signIn.withGoogle(location.origin + '/')`. **Sign out** in Settings calls `signIn.signOut()`.
5. Each request to our API sends `await signIn.token()` as the Bearer token. Answer `NOT_SIGNED_IN`: ask `signIn.renew(token)` and repeat the request once. Only when that gives `null` the sign-in has ended: call `signOut()`.

A sign-in lasts until the person signs out. Signing out counts for that browser only: other devices stay signed in.

The three settings come from Roshan when it is time. Only the publishable key (`sb_publishable_…`) may be in the website.

## Requests

| Request | Send | Get back |
|---|---|---|
| `GET /api/account` | | `Account` |
| `DELETE /api/account` | | nothing |
| `GET /api/workspaces` | | `Workspace[]`, last opened first |
| `POST /api/workspaces` | `NameWorkspace` | `Workspace` |
| `GET /api/workspaces/:id` | | `Workspace`. Call it when the page opens: it sets "Opened today" |
| `PATCH /api/workspaces/:id` | `NameWorkspace` | `Workspace` |
| `DELETE /api/workspaces/:id` | | nothing. Its reports go too: ask first |
| `GET /api/workspaces/:id/reports` | `?cursor=` | `Page<Report>`, newest first |
| `POST /api/reports` | `StartReport` | `StartedReport` |
| `POST /api/reports/:id/uploaded` | `FilesArrived`, or nothing | `Report` |
| `GET /api/reports/:id` | | `Report` |
| `POST /api/reports/:id/password` | `GivePassword` | `Report` |
| `POST /api/reports/:id/retry` | | `Report`. Only when `error.retryable` |
| `DELETE /api/reports/:id` | | nothing. Ask first. A held credit comes back; a spent one does not |
| `GET /api/reports/:id/page` | | `ReportPage` |
| `GET /api/reports/:id/pdf` | | `ReportPdf`: a link that works for 5 minutes |
| `GET /api/credits` | `?cursor=` | `Page<CreditTransaction>` |
| `POST /api/payments` | `StartPayment` | `StartedPayment` |
| `GET /api/payments` | `?cursor=` | `Page<Payment>` |
| `GET /api/payments/:id` | | `Payment` |
| `GET /api/stats/web`, `/api/stats/bot` | `?days=` 1, 7, 30 or nothing for all | `StatsAnswer`. Only for the owner; for everyone else the address does not exist |

## Main page: from file to report

1. The upload box takes 1 to 6 files. Say "All from the same bank". Show each file with a remove button. Next to it, a dropdown: **New workspace** (chosen at first), then the names from `GET /api/workspaces`.
2. **Generate report** sends `POST /api/reports` with all the files' names and sizes, and `workspaceId`: `null` for a new workspace, or the chosen id. Make a new random `requestKey` each time files are chosen, and send the same one when repeating: ten clicks then make one report. Also switch the button off after the first click. With `null` the backend makes "Workspace 1", "Workspace 2" and so on.
3. Send each file to its own `uploadUrls` entry (same order) with `PUT`. Show the progress.
4. When all have arrived: `POST /api/reports/:id/uploaded`. Now it is queued and 1 credit is held.
5. Open the workspace (`report.workspaceId`), or stay and show the stage. The person can leave the page.
6. When the status is in `HAS_REPORT`, offer **Open report** and **Download**. The workspace name can be changed at any time.

**A locked file.** Best: find it in the browser when the file is chosen, ask for its password there, and send it in step 4. Otherwise, or when that password was wrong: status `needs_password`: ask for the password of each file whose `state` is `needs_password` or `wrong_password`, one at a time. A password is also tried on the other locked files, so one is often enough.

**A failed report.** `error.message` says why. The file whose `state` is `failed` is the one that stopped it. Offer to choose the files again.

**Wrong files.** `NOT_A_STATEMENT`, `SCAN_NOT_SUPPORTED` and `FILE_NOT_SAFE` are errors of a failed report; the credit is back. After 3 of them in 24 hours, steps 2 and 4 answer `UPLOADS_PAUSED` for an hour, after 6 for a day: show its message, it says how long.

**Several at once.** People use several tabs, and the laptop and the phone together. Up to 5 reports (`LIMITS.reportsAtOnce`) can be waiting or being made for one person; then steps 2 and 4, a password and a retry answer `REPORT_IN_PROGRESS`. Keep the chosen file and say so. A report waiting for a password does not count. Uploads in other tabs go on. Other files chosen after an upload that did not finish: send that one's `requestKey` as `replaces`, and it is taken away.

No credits: step 2 or 4 answers `INSUFFICIENT_CREDITS`. Offer **Buy credits**. After buying within 2 hours, repeat step 4: the files need not be sent again.

## Workspace page

- **Simple:** one row for each report. **Detailed:** the same rows with `months` drawn on one shared time line. A month outside a report's `months` gets the dotted line.
- "Add statement" in the design makes a new report in this workspace: the same steps as on the main page, and 1 credit.
- The sentence at the top ("₹8,79,000 came in across 3 accounts") is made by the website from the rows: add up `moneyIn`; count different `bank` + `accountEnds`.

## Report page

`GET /api/reports/:id/page` has the main numbers in `overview`, `cashflow` and `checks`, and every list of the PDF in `details`. Reports made before 27 December 2026 have no `details`: show what `cashflow`, `loansAndReturns` and `parties` hold. A flag's `section` says where to read more. The red box is `report.problem`; **Show entry** opens `problem.places`. For kind `check`, never use the word suspicious. With `problem.missing` nothing is wrong: say which statement is missing. That month has `noStatement` in `cashflow`: leave it out of averages.

After 180 days the status is `removed`: the PDF and all its numbers are gone. Only the file names, bank, dates and entry count stay.

## Buying credits

1. `POST /api/payments` with the `plan` (an id from `PLANS`), for `single` also the `count`, and a new random `requestKey`.
2. Send the browser to `checkoutUrl` (Razorpay's own page).
3. Razorpay sends the person back to `/billing?payment=<id>`. Ask `GET /api/payments/:id` until it is not `pending`, then load the account again. Never add credits in the website.
