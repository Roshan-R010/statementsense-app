# Database

Postgres on Supabase. Only branch1 edits this folder.

- `migrations/`: run in order. Never change one that has been used on the real project; add a new file.
- Test: `npm install`, then `npm test`. It starts a throwaway Postgres on this computer. It needs no account and touches no real data.

The browser cannot reach these tables. The API and the worker use them through the functions, which check the owner and the credits.
