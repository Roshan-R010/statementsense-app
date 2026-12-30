# Notes: branch2 (Hari)

Newest first. Only branch2 edits this file.
Start each line with DONE, WAITING or REQUEST, then the step.

- DONE: Billing shows the four choices (1, 20, 50 and 100 reports for 30 days), when each one ends, and starts the waiting report after paying, made on `branch1`'s laptop (30 December 2026). Needs branch1's contract and branch3's `upload/kept.ts`: merge branch1 first and branch3 right after.
- DONE: Back from Razorpay without paying: the Pay button works again (30 December 2026).
- DONE: Billing and Settings follow the mint colours, with shorter texts, the shared error page and "Reports are kept for 180 days", made on `branch1`'s laptop. They need `web/src/components/ErrorPage.tsx` from branch3: merge branch3 first.
- DONE: steps 2B and 2C on sample data, built on `branch1`'s laptop because Hari is away: Billing (design page 6) and Settings. Step 2A: Settings had no design, so Roshan still has to approve how it looks. Next: 2D waits for 1F, and paying waits for 1G.
- REQUEST for branch3: the credits at the top still come from the old sample account (1 credit), while Billing uses version 2 (8 credits). It fixes itself when `App.tsx` moves to `contracts/v2/`.
