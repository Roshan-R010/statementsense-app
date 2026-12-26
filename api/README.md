# API

Answers the requests in `../contracts/v2/README.md`. Only branch1 edits this folder.

- Test: `npm install` here and in `../db`, then `npm test`. Uses a throwaway database and a stand-in for Supabase: no account needed.
- Settings (never in git): `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `WORKER_PUBLIC_KEY`, `APP_URL`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`.
- Without the Razorpay keys everything works except buying credits.
