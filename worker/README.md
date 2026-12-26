# Worker

Takes one waiting report at a time, reads its 1 to 6 files with the `Analyser` core, stores the report, and deletes old files. Only branch1 edits this folder. It has no public address: it asks Supabase for work.

- The core is never copied here. `ANALYSER_COMMIT` says which version of `Analyser` to use.
- Each report is made in a process of its own, with a time limit and without our keys.
- Run, with `Analyser`'s Python: `python -m cloud_worker` in this folder.
- Test: `../../Analyser/.venv/Scripts/python -m pytest tests` here. Needs Node for one test. No account or real file needed.

| Setting | What |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | The project |
| `WORKER_PRIVATE_KEY_FILE` | Opens statement passwords. The API has the matching public key |
| `ANALYSER_DIR` | Where `Analyser` is |
| `HEAVY_LOCK` | A file that the Telegram bot locks too (the same setting in its `.env`), so that one works at a time. Without it the worker does not start |
| `ANTHROPIC_API_KEY`, `AI_RUPEES_A_DAY` | Claude for layouts we do not know. Without a limit it is off |

**Shared lock with the Telegram bot:** the worker waits as long as the bot works. The bot waits 2 minutes at most, then goes ahead beside us, so the worker also needs its memory limit. Do not run this on the bot's server before the bot there has the lock too. The core's AI self-fix is not used.
