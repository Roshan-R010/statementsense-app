# Worker

Takes one waiting report at a time, reads its 1 to 6 files with the `Analyser` core, stores the report, and deletes old files. Only branch1 edits this folder. It has no public address: it asks Supabase for work.

- The core is never copied here. `ANALYSER_COMMIT` says which version of `Analyser` to use.
- Each report is made in a process of its own, with a time limit and without our keys. On Linux it sits in a closed box (`closed.py`): no network, only its own folder, and nothing of it stays running. Its questions to Claude go through the worker (`claude.py`), which holds the key and counts the money.
- The last step for a statement nothing else can read is the core's self-fix: Claude writes the missing piece of code, which runs inside the box. Codes that worked before are tried first, free. At most ₹35 and 5 minutes a report, inside `AI_RUPEES_A_DAY`. The worker keeps a code only if Claude wrote it in that report. `SELF_FIX=off` stops it.
- Run, with `Analyser`'s Python: `python -m cloud_worker` in this folder.
- Test: `../../Analyser/.venv/Scripts/python -m pytest tests` here. Needs Node for one test. No account or real file needed. The box is Linux only: `bash tests/linux.sh` runs the same tests on Ubuntu, in Docker.

| Setting | What |
|---|---|
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY` | The project |
| `WORKER_PRIVATE_KEY` | Opens statement passwords (base64, PKCS 8). The API has the matching public key. Not a file: the process that opens strangers' files could read it |
| `ANALYSER_DIR` | Where `Analyser` is |
| `HEAVY_LOCK` | A file that the Telegram bot locks too (the same setting in its `.env`), so that one works at a time. Without it the worker does not start |
| `ANTHROPIC_API_KEY`, `AI_RUPEES_A_DAY` | Claude for layouts we do not know. Without a limit it is off |
| `WORKER_BOT_NUMBERS` | The file with the Telegram bot's numbers, passed on every 5 minutes for the owner's page (`/stats`). The bot writes it when the folder `bot` is beside `HEAVY_LOCK` |
| `AI_MEMORY` | A folder of its own, where the core keeps Claude's answers so that the same page is never paid for twice |

**Shared lock with the Telegram bot:** the worker waits as long as the bot works. The bot waits 2 minutes at most, then goes ahead beside us, so the worker also needs its memory limit. Do not run this on the bot's server before the bot there has the lock too.

## On the server

The Telegram bot's server: Ubuntu 24.04, 2 processors, 1.9 GB of memory. The worker has its own user, folder (`/opt/statementsense`), copy of `Analyser` and memory limit (`server/statementsense-worker.service`). It cannot read `/home`, where the bot is.

1. Once: `sudo install -d -o ubuntu -g ubuntu /opt/statementsense`, then `git clone https://github.com/Roshan-R010/statementsense-app /opt/statementsense/app`.
2. `bash /opt/statementsense/app/worker/server/setup.sh`: installs or updates, and does not start it.
3. `bash /opt/statementsense/app/worker/server/check.sh`: tries it with an invented statement.
4. Once: put the keys in `/etc/statementsense/worker.env`, readable by root only. `node api/local-settings.mjs` makes that file on Roshan's laptop, in `~/.statementsense/`.
5. The bot needs `HEAVY_LOCK=/var/lib/statementsense/heavy.lock` in its `.env`, and a restart.
6. `sudo systemctl enable --now statementsense-worker`. Its log: `journalctl -u statementsense-worker`.

Something wrong? `sudo systemctl disable --now statementsense-worker` stops only the worker. The bot goes on.
