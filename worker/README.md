# Worker

Takes one waiting statement at a time, reads it with the `Analyser` core, stores its report, and deletes old files. Only branch1 edits this folder. It has no public address: it asks Supabase for work.

- The core is never copied here. `ANALYSER_COMMIT` says which version of `Analyser` to use.
- Each file is opened in a process of its own, with a time limit and without our keys.
- Run, with `Analyser`'s Python: `python -m cloud_worker` in this folder.
- Test: `../../Analyser/.venv/Scripts/python -m pytest tests` here. Needs Node for one test. No account or real file needed.

| Setting | What |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | The project |
| `WORKER_PRIVATE_KEY_FILE` | Opens statement passwords. The API has the matching public key |
| `ANALYSER_DIR` | Where `Analyser` is |
| `ANTHROPIC_API_KEY`, `AI_RUPEES_A_DAY` | Claude for layouts we do not know. Without a limit it is off |

Not built yet (step 1F): the shared lock with the Telegram bot. Do not run this on the bot's server before that. The core's AI self-fix is not used.
