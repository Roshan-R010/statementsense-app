# Front page and 30-day plans

**Built on 30 December 2026.** Different from the text below: the landing page keeps the look of the first website (sage, deep green, gold), is at `/` when signed out and at `/welcome` always; a locked file's password is asked only after signing in; policy pages are `/terms`, `/privacy`, `/refunds`, `/shipping`.

Asked by Roshan, 30 December 2026. Status: waiting for approval.

## Why

Let people try StatementSense before anything is in the way: choose a statement the moment they land, sign in only to get the report. Prices become the same as the Telegram bot's.

## What it is

1. **Front page**, shown at `/` to anyone not signed in, inside the web app. It replaces the separate `statementsense-website`.
2. **Four choices to buy**, instead of any number of credits at Rs 49.
3. **Terms, privacy and refund pages** inside the web app, matching both.

Not included: payments with real money, putting the site online, teams on the website, automatic renewal, a single report on Telegram.
It would be a failure if: someone signs in and the files they chose are gone; someone pays and the reports are missing or end early; a page promises something the product does not do.

## Front page

From top to bottom:

- Bar: S logo and name; Sample, Pricing, Sign in.
- Headline "Bank statements. One clear report." and the same upload box as New analysis (up to 6 files, passwords, remove). Below it: "Rs 39 for one report".
- Sample report: the invented business, a few pages of the real report, and the full PDF.
- Pricing: the four choices. Pro is marked as popular. "Buy" asks to sign in, then opens Billing with that choice.
- Contact (email, WhatsApp, Telegram bot) and links to the policies.

Look: the web app's mint, black chalk lines and S logo. Few sentences. Works on phones.

### From files to report

1. The person chooses files and enters any passwords. Nothing leaves their computer yet.
2. Generate report opens a small box: "Sign in to get your report" and Continue with Google.
3. Back from Google, the files are still there and the report starts by itself, once. If a locked file's password was typed before, it is asked for again: passwords are never stored in the browser.
4. No credits (every new account, there is no free report for now): the files stay and Billing opens with the choices. After paying, one click makes the report.

Today the website deletes the chosen files whenever nobody is signed in. That changes to: only when someone signs out, deletes their account, or after 1 hour.

Pressing Back or cancelling at Google returns to the front page with the files still chosen.

## Plans

| Choice | Reports | Price | Lasts |
|---|---|---|---|
| Single report | 1 | Rs 39 | 30 days |
| Starter | 20 | Rs 699 | 30 days |
| Pro (popular) | 50 | Rs 1,499 | 30 days |
| Business | 100 | Rs 2,499 | 30 days |

- The 30 days start when the payment arrives.
- Buying a plan while one runs: starts at once, runs 30 days from that day, and unused plan reports move to it.
- Everything bought ends 30 days after paying, also a single report. Each single has its own 30 days and never makes a plan longer. What ends first is used first. Only credits we give ourselves never end.
- New accounts get no free report for now (`free_credits()` in 0010: 0; change to 1 to give one again).
- When the 30 days end, unused plan reports are gone. A report already being made is finished.
- A report that fails gives its credit back to where it came from. If that plan ended meanwhile, it comes back as a credit that never ends.
- Nothing renews by itself. Billing shows "20 reports left, until 29 January".
- Credits people have now stay as they are and do not end.
- Prices are set only in the database; the browser sends which choice, never a price.

## Approaches

- **A. Inside the web app (chosen).** Files stay in the same browser address, one design, one site to look after. The first visit loads the app's code.
- **B. Keep the separate website and send people over.** Files cannot be passed between two addresses, so they would have to choose them again.
- **C. Upload before sign-in.** Statements of strangers would sit on our server without an owner. More risk and more rules, for nothing the person would notice.

For the plan end date:

- **One end date for each person (chosen).** Same behaviour as an upgrade in the bot, simple to explain.
- **An end date for each purchase.** More exact, but "12 end Friday, 40 end on the 20th" is hard to follow.

## Left to the builder

Layout details, animation, names in the code, how the end date is stored. Follow `contracts/v2`, the shared dropdown and the existing chalk box.

## Checked before it is called done

- The whole path in a hidden browser: files, sign in, report made once; also cancel at Google, refresh, two tabs, a phone, a locked file, no credit left.
- Plans: right number and end date, bought twice, bought while one runs, ended while a report is being made, failed after the end, ten clicks on Pay, wrong amount paid.
- All existing tests.

## Order

Plans in the database and API; Billing; front page; policies. The old website then only points to the new page.
