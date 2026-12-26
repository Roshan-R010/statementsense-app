# API

Answers the requests in `../contracts/README.md`. Only branch1 edits this folder.

- Test: `npm install` here and in `../db`, then `npm test`. Uses a throwaway database and a stand-in for Supabase: no account needed.
- Settings (never in git): `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `WORKER_PUBLIC_KEY`.
- Not built yet (step 1G): payments, packs, "Send to support" and deleting an account. They answer `SERVICE_UNAVAILABLE`.
