# Notes: branch1 (Roshan)

Newest first. Only branch1 edits this file.
Start each line with DONE, WAITING or REQUEST, then the step.

- DONE: the owner's page `/stats`, Web and Bot apart (Roshan, 1 January 2027): `0014_numbers.sql`, `GET /stats/web` and `/stats/bot` for `ADMIN_USER_ID` only, `Stats` in the contract. Order: `0013` and `0014` into the real database, the API with its new secret, then the website, then the server (setup.sh makes the folder for the bot's numbers).
- DONE: the self-fix, the last step for a hard statement, also works on the website (Roshan, 1 January 2027): see `worker/README.md`. At most ₹35 a report, inside `AI_RUPEES_A_DAY`. Order: the website with the new privacy text first, then the server update.
- DONE: several single reports in one payment (Roshan, 1 January 2027): `StartPayment.count`, 1 to `LIMITS.singlesAtOnce`, in `0013_several_single_reports.sql`. Order: `0013` into the real database, the API, then the website.
- DONE: Claude's answers are kept on the server (`AI_MEMORY`), so the same page is never paid for twice (Roshan, 31 December 2026). Claude is on for the website with `AI_RUPEES_A_DAY=100` in `/etc/statementsense/worker.env`.
- DONE: files that are no statement, scans and harmful files are refused with their own errors, and 3 of them pause uploads (Roshan, 31 December 2026): `0012_wrong_files.sql`, 4 new codes in `ErrorCode`. The API also counts requests for each account. `worker/ANALYSER_COMMIT` has the new reader, and `0012` is on the real database. The API is updated after this is merged.
- DONE: several tabs, and the laptop and the phone together (Roshan, 31 December 2026). Up to 5 reports at once for one person (`LIMITS.reportsAtOnce`), an upload in another tab goes on, `StartReport.replaces`, and people take turns at the report maker: `0011_several_reports_at_once.sql`. `sign-in.ts`: signing out counts for one browser only, `person()` instead of `needed()`, `renew()` before giving up, `NotReachable` instead of "signed out". WAITING: apply `0011` to the real database, then update the API. The API online now also works with `0011`.
- DONE: 1 report for ₹39 and plans of 20, 50, 100 reports, all for 30 days (Roshan, 30 December 2026): `PLANS`, `Account.plan` and `Account.singles` in the contract, no free credit for new accounts for now, `POST /payments` takes `plan`, `0010_plans_for_30_days.sql`. `creditPricePaise` is gone. `0010` is on the real database (30 December 2026). The API with it is deployed. An email after each sign-in, through Resend (`api/src/email.ts`): built and deployed, sends nothing until `RESEND_API_KEY` is set. WAITING from Roshan: the Resend key, a domain, the Razorpay keys. Merge branch1 before branch2 and branch3.
- DONE: `POST /reports/:id/uploaded` also takes the passwords of locked files (`FilesArrived`), so a report starts without asking. `0009` is in the real database and the API is deployed (30 December 2026). The worker did not change.
- DONE: `problem.missing` names the days no statement was given for ("April 2026"): nothing is wrong then. That month has `noStatement` in `cashflow` and no average counts it. It needs the new code in `Analyser` (combine.Gap): update `worker/ANALYSER_COMMIT` when that is committed.
- DONE: reports are kept for 180 days, not 30 (Roshan, 27 December 2026). Uploaded statements still go as soon as the report is ready.
- DONE: the worker keeps trying for a minute when the connection to Supabase drops, so a reading is not lost. Tested by cutting a real connection for 14 seconds.
- DONE: one credit costs ₹49 (branch3 asked, 28 December 2026). Only `credit_price_paise()` sets the price: `0008_credit_costs_49.sql`. Payments already started keep their amount. WAITING: apply `0008` to the real database. `0007` (180 days) comes in the next pull request of branch1.
- DONE: `ReportPage` has `details`: every list of the PDF, for the report design of 27 December 2026. Flags have a `section` and shorter sentences. The database and the API did not change. The worker needs the new code.
- DONE: one report is made from 1 to 6 statements of one bank, chosen together on the main page. 1 credit = 1 report. One file fails: all fail. The billing design's text "One credit reads one statement" is out of date.
- DONE: steps 1D and 1E, rebuilt for the new designs: contract version 2, database, API and worker, tested on this computer. Nothing is online yet.
  - Security test done: `secure/TESTED.md`. New for branch3: one report at a time (`REPORT_IN_PROGRESS`), and `requestKey` when starting an upload.
  - branch3: 3C can start on `contracts/v2/` once this is merged. The old contract stays until your pages have moved.
  - branch2: the Credits and All reports pages are dropped. Billing and Settings remain.
  - Next for branch1: 1F. Steps 3D and 2D wait for it.
- Step 1D: the database and the API are written and pass their tests on a throwaway database. Not yet on the real Supabase project. Step 3D still waits for 1F.
- DONE: step 1B, the contract. Next: branch3 can set up the website (3B). Step 1C is dropped, so branch3 owns `web/`.
