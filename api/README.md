# API

Answers the requests in `../contracts/v2/README.md`. Only branch1 edits this folder.

- Test: `npm install` here and in `../db`, then `npm test`. Uses a throwaway database and a stand-in for Supabase: no account needed.
- Settings (never in git): `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `WORKER_PUBLIC_KEY`, `APP_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_USER_ID`.
- `node local-settings.mjs` writes them to `.dev.vars` (never in git) from `../.env`.
- On this computer, in Cloudflare's own engine: `npm run dev`, then http://127.0.0.1:8787/api/account answers "please sign in".
- On Cloudflare: `npx wrangler login` once, then `npm run deploy`, and once `npx wrangler secret bulk .dev.vars`.
- `ADMIN_USER_ID` is the one account (its id in `profiles`) that may open `/stats`, the owner's numbers. Without it nobody can. Everyone else gets "not found".
- One address on the internet may send 300 requests a minute (`wrangler.jsonc`).
- Without the Razorpay keys everything works except buying credits. The same with test keys (`rzp_test_...`) once `APP_URL` is an address on the internet: everyone knows the test card.
- Without `RESEND_API_KEY` no emails are sent. Without `EMAIL_FROM` (an address at a domain verified at Resend) they reach only the owner of the Resend account.
