# Notes: branch3 (friend)

Newest first. Only branch3 edits this file.
Start each line with DONE, WAITING or REQUEST, then the step.
# Upload-first prototype

The reference-inspired frontend is in `design/branch3/prototype/`. It opens on PDF upload, then shows the workspace after a PDF is chosen. `npm run build` passes. The branch ownership check passes. Integration into `web/` waits for branch1's website starter and ownership handoff.

DONE: step 3B first screen. The upload-first design is now in `web/` using React, Vite and TypeScript. It reads the account, workspace, file limits and error text from `contracts/`. PDF or Excel selection opens the default workspace. Menu includes Reports and feature pages load automatically. `npm run build` passes. The API flow and remaining sample-data screens are step 3C and 3D work.

DONE: step 3C sample-data main flow. Added sign-in preview, workspace list and overview, statement states and selection, zero-credit preview, and a single-report screen. All report, Settings, Credits, and Billing pages remain with branch2. Tests: `npm run build` passed, `bash scripts/check-owners.sh` passed, and the statement-to-report flow opened in the browser. Next: step 3D waits for step 1F from branch1. Tell everyone to pull `main` after this PR is merged.

DONE: Pulled branch3 through `6ed9b5d`, then updated branch3-owned sign-in, workspace, and report screens for `contracts/v2/`. The main upload page was left untouched. Workspaces now contain reports; the report screen covers all v2 states and five sections. Browser checked Workspace 1 to its sample report. `npm run build` and `bash scripts/check-owners.sh` pass. Download and authentication remain sample-only until the API is connected.

WAITING: The design file `StatementSense theme options.pdf` is not in this checkout. Requested it from Roshan for exact visual matching.

DONE: The design PDF was provided. Rebuilt only the Workspaces list from its page 3 reference: compact three-column cards, green action and logo, sidebar account footer, nine invented sample workspaces, relative opened dates, processing label, search and sort. The existing upload, workspace detail, report, Billing and Settings pages were not redesigned. `npm run build` passes and the browser shows all nine cards with working search. Next: wait for approval of this page before designing the next page.

DONE: Fixed the blank hosted preview by normalising trailing slashes in `App.tsx`. The packaged build now opens `/workspaces/` with all nine cards. `npm run build` and the branch ownership check pass.

DONE: Matched the sample report overview (`rpt_suspicious`) to page 4 of the supplied design reference. Added the breadcrumb, report heading, warning, summary figures, chart, watch panel, and responsive styling in `web/`. The five report tabs and warning detail toggle work with `contracts/v2/` sample data. The other report states retain their existing layout. Browser checked the overview and interactions; the hosted preview opens this report directly. Download remains sample-only until the API is connected.

DONE: Matched the New workspace dialog to the supplied modal reference, over the existing Workspaces list. The dialog opens from New workspace and from the hosted preview's `?new=1` route; Cancel, close, backdrop, Escape, and Create work in sample mode. `npm run build` passes. The managed preview relay timed out, so browser QA for this dialog remains unverified; the production Site deployment is the review preview.

DONE: Enlarged the Sample Traders report overview after feedback that it appeared zoomed out on multiple computers. Report text, navigation, actions, figures, and chart labels are larger, with a two-row metric layout on narrower screens. The rest of the Workspaces list and dialog retain their styling. The managed browser preview relay timed out; production build and branch ownership checks passed, and the hosted report preview was updated.


DONE: The report page is rebuilt from the design "Page 3 · Report" of 27 December 2026: Summary, Cashflow, Returns, Recurring, Loans, Parties, Unknown entries, Cheques and Charts, each with its own address (`?section=loans`). The old page is gone. It needs `details` in `contracts/v2/` from branch1: merge that first. Reports made before that show what they have.

DONE: Changed the shared app navigation to the supplied charcoal rail: compact logo, stacked icon and label links, highlighted active icon, bottom Settings, and account initials. The page content and Billing/Settings features stay as they are. `npm run build` passes after installing the latest locked dependencies.

REQUEST for branch1: Set one credit to ₹49 (4900 paise) everywhere. Add a new database migration replacing `public.credit_price_paise()` so both payment amounts and `GET /account` return 4900; do not edit the already applied `0003` migration. Update `contracts/v2/samples.ts` account and sample payment, the price example in `contracts/v2/types.ts`, and price expectations in `db/tests/db.test.mjs` and `api/tests/api.test.mjs` (2 credits: 9800 paise; 3: 14700). Update the ₹50 references in `FRONTEND_BUILD_PLAN.md` and `secure/TESTED.md`, then run payment tests. Billing already reads `account.creditPricePaise` and calculates the Pay total, so branch3 has no price constant to change. This request comes from the user; branch3 ownership rules prevent changing branch1's pricing source.

DONE: Replaced the chart badge with a minimal S mark in `web/public/mark.svg`. The same SVG now appears in the desktop sidebar, mobile header, sign-in wordmark, and browser tab. `npm run build` passes.

DONE: One report can be deleted from its workspace, with a question first. Workspaces used last are loaded before they are clicked. A missing month is named instead of "Please check". Reports are kept for 180 days. Needs `problem.missing` in `contracts/v2/` from branch1.

DONE: The shared menu is dark and 248 px wide: logo and name, an icon beside each label, a green icon on the open page, Settings and the account name at the bottom. A 64 px rail came first and was too thin (Roshan, 28 December 2026). The website colours follow the Mint design, a little stronger.

DONE: Inside a workspace, Simple and Detailed show one black chalk box per report: `Open report`, and `Download PDF` and `Delete` in the "..." menu. In Detailed, money in is green and money out black, and the months of all reports line up. Roshan chose it from three designs (28 December 2026).

DONE: One dropdown for the whole website (`web/src/components/Dropdown.tsx`: `Menu` for actions, `Select` to choose one). The chosen files stay when another page is opened (`web/src/features/upload/use-upload.ts`); signing out forgets them.

DONE: The chosen files also stay after a refresh and after paying (`web/src/features/upload/kept.ts`). They are kept in this browser only (IndexedDB, for each tab), and removed once sent or taken away, on signing out, and after an hour. If the tab was closed, they are removed the next time the website is opened. The privacy text should say this.

DONE: A report that waits for more than a minute says "Your report has not started yet" instead of a percentage (`web/src/features/report/waiting.ts`), also in the workspace.

DONE: One error page for everything (`web/src/components/ErrorPage.tsx`): a crashed page, no internet, a problem on our side, a deleted report or workspace, and a wrong address. `LoadError` is for something that did not load, `Guard` catches crashes, and `index.html` has a message for when the website does not start. Small mistakes stay as a line beside the button.

DONE: The upload box and the box to buy credits have the black chalk line of the workspace boxes. The small line under each report title is gone, and "Cheques" is called "Cheque wise" (Roshan, 29 December 2026).

DONE: A locked file asks for its password on the upload page, as soon as it is chosen (`web/src/features/upload/locked.ts`, `use-locks.ts`; Roshan, 29 December 2026). The browser tries the password itself (PDF with `pdfjs-dist`, Excel with our own check). One that works is tried on all the other files. Passwords stay in the memory of the page only. An old locked .xls cannot be tried here: the report maker does. Needs `FilesArrived` from branch1.

DONE: Back from Google without signing in: the button works again. A file dropped beside the upload box no longer makes the browser leave the website. Escape and a click outside close the rename and delete boxes of a workspace (30 December 2026).

DONE: Front page, policy pages and the new logo, made on `branch1`'s laptop (30 December 2026). `/` shows the front page when signed out and `/welcome` always; files can be chosen at once and sign-in is asked only at Generate; `/terms`, `/privacy`, `/refunds` and `/shipping` open for anyone. Needs branch1 (contract) and branch2 (Billing) in `main` first.

DONE: Phone home-screen icon with the new logo: `web/public/apple-touch-icon.png`, linked in `web/index.html` (31 December 2026).

DONE: Staying signed in, several tabs, laptop and phone together (31 December 2026). A refused request renews the sign-in and tries once more before anyone is signed out; without an answer from the sign-in service the page says "try again" instead of showing the front page; another person signing in in another tab leaves nothing of the first one. Coming back to a tab brings credits, workspaces and reports up to date. A duplicated tab has its own copy of the chosen files. Needs branch1's `contracts/v2` of the same day (`sign-in.ts`, `replaces`).

DONE: Ready for search engines (31 December 2026). New pages `/pricing` and `/sample-report`. Every public page has its own title, description and link picture (`web/src/features/landing/heads.ts`), and opens at once, without waiting for the sign-in check. `npm run build` writes one finished HTML file for each of them (`web/public-pages.ts`), with `robots.txt` and `sitemap.xml`. For whoever puts the website online: build with `SITE_URL=https://the-address`; answer `/pricing` with `pricing.html` and so on; answer the app's own addresses (`/workspaces/...`, `/billing`, `/settings`, `/sign-in`) with `app.html`, not `index.html`. All click-throughs pass (8 suites), and 10 sign-in cases on the real system.

DONE: No scans (31 December 2026). A PDF with only pictures is found in the browser as soon as it is chosen (`web/src/features/upload/locked.ts`, state `scan`), and Generate does not send it. All 53 real PDFs we have open as before. The report maker checks again. Its new errors (`NOT_A_STATEMENT` and others) show their own message on the report page and need no change here.

DONE: Ready to be put online at statementsense.pages.dev, in place of the first landing page (31 December 2026): `npm run host` in `web/`, see `web/README.md`. Tried in Cloudflare's own engine on the laptop with an invented person and statement on the real system: public pages, the Google button, upload, report, wrong address; no refused scripts or fonts. Nothing is uploaded yet. The API sells nothing with Razorpay's test keys once `APP_URL` is on the internet.

DONE: `/banks` (opens for anyone: the 18 banks whose real statements we read, and "Don't see your bank?") and `/support` (in the app's menu, above Settings: WhatsApp and email). A failed report has `Get help`, which opens WhatsApp with the report's number typed, never a name, bank or file name. The phone number and email are in `web/src/contact.ts`. When a new bank gets its own settings in Analyser, add it to `web/src/features/landing/banks.tsx`, with its colour logo in `web/public/bank-logos/` (named by the first four letters of the IFSC; most are from github.com/praveenpuglia/indian-banks). Billing's link to `/support` is on branch2 (2 January 2027).

DONE: Without a credit, the box with the chosen files shows `Get my report · ₹39` as its main button, instead of a red line under the box. Passwords are asked first. It opens Billing with Single report chosen; `or 20 reports for ₹699` opens it with Starter (Roshan, 2 January 2027).

DONE: The logo in the app opens the front page (`/welcome`), which shows `Open app`. With files chosen it opens in a new tab, so they stay (Roshan, 2 January 2027).

DONE: `web/index.html` has the tag that proves to Google Search Console that the website is ours. Do not remove it (Roshan, 2 January 2027).
