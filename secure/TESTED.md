# What we tested so nobody gets hurt

Last full run: 27 December 2026. The API is online at a test address and passed `live.mjs` there. The worker still runs on Roshan's laptop only.
Add a line here for every new risk we think of, also when it is not solved yet.

- **PASS**: an automatic test tries it every time.
- **LIVE**: also tried on the real Supabase, with invented people, and removed afterwards (`secure/tests/live.mjs`, 26 December).
- **OPEN**: not solved or not tested yet.

## One person seeing another person's things

| What we tried | What happens | |
|---|---|---|
| B opens, renames, deletes, uploads to or downloads A's workspace or report | "We could not find that" | PASS, LIVE |
| B opens A's payment | "We could not find that" | PASS |
| B, signed in, asks the storage for A's report file directly | Refused | LIVE |
| Website sign-in is off: does it contact Supabase? On, but with the secret key? | Off: never. With the secret key it refuses to start | PASS |
| Using a sign-in after its account was deleted | Refused, and the report's row is gone | LIVE |
| No sign-in, or a made-up one | Refused | PASS |
| Reading our tables straight from the browser, signed in or not | Refused | PASS, LIVE |
| Giving yourself credits, or marking a payment paid, straight in the database | Refused | PASS, LIVE |
| Listing the private files | Shows nothing | LIVE |
| A file named `../../other/person.pdf` | The name never decides where it is stored | PASS |

## Clicking many times, and two things at once

| What we tried | What happens | |
|---|---|---|
| The same upload click 10 times at once | 1 report, 1 workspace, 1 credit held | PASS |
| Starting a new report while one is being made, in the same, another or a new workspace | "Another report is being made" | PASS, LIVE |
| Getting around that with a password or "Try again" on another statement | Same answer | PASS |
| Two started at exactly the same moment | Only one runs | PASS |
| "The file has arrived" told 10 times | Read once, 1 credit | PASS |
| Many uploads that are never finished | Only the last one stays. 60 files an hour at most | PASS |
| 400 requests at once from one place, in Cloudflare's engine on the laptop | About 300 a minute answered, the rest refused before Supabase is asked | PASS, tried 27 Dec |
| Paying with Razorpay's test card on the website | Test keys sell nothing unless the website is on our own computer | PASS |
| Too many requests from one account through many addresses | Refused, counted for the account too | PASS |
| More than 30 readings a day, also by deleting them in between | Refused until tomorrow | PASS |

## Several files in one report

| What we tried | What happens | |
|---|---|---|
| 1 to 6 files of one bank | One report, 1 credit | PASS, LIVE (2 files) |
| 0 or 7 files, or one of a wrong type | Refused before anything is uploaded | PASS |
| One of the files cannot be read | No report, credit back, all files deleted | PASS |
| Files of two different banks | No report, credit back, and it says why | PASS |
| One bank we could not name next to a known one | Allowed: we cannot be sure they differ | PASS |
| Statements that add up alone but do not join, or any other failed check | The website says "check by hand", never "ready", just as the PDF does | PASS, LIVE |
| The same statement twice | Its entries are counted once | PASS |
| One locked file among open ones, or two with different passwords | Asks only for those, keeps the ones that worked | PASS |
| Giving a password for another person's file | Refused | PASS |

## Payments and credits

| What we tried | What happens | |
|---|---|---|
| Pay clicked 10 times at once | 1 payment, 1 link, credits added once | PASS |
| The browser sends its own price or "paid" | Ignored: ₹49 a credit, and only Razorpay's answer counts | PASS |
| Coming back with a made-up "paid" address | No credits | PASS |
| Paid too little | No credits | PASS |
| 0, 1.5, "2" or 101 credits | Refused | PASS |
| More than 20 payments started in an hour | Refused | PASS |
| Browser closed after paying | Credits arrive at the next visit | PASS |
| Money arrives after the link ended | Credits are added once, when that payment is opened again | PASS |
| Razorpay is down | No charge. The rest of the site works | PASS |
| A reading fails, is deleted, or stops halfway | The credit comes back once | PASS |
| A new account with the same email, or `a.b+2@gmail.com`, for another free credit | No second free credit | PASS |

## Bad files and strange input

| What we tried | What happens | |
|---|---|---|
| Over 20 MB, 0 bytes, `.csv`, `bill.pdf.exe` | Refused | PASS |
| Saying 9 bytes but sending 21 MB | Refused when it arrives. Supabase also refuses over 20 MB | PASS, LIVE |
| Random bytes, an empty PDF, half a PDF, a web page named `.pdf` | "Could not be read", credit back, next person is served | PASS |
| A small Excel file that opens to 400 MB | Refused, credit back | PASS |
| A letter, a price list, a loan schedule | "Does not look like a bank statement", credit back, Claude is not asked | PASS |
| A scan or a photo | "No scans or photos", in the browser before anything is sent, and again at the report maker | PASS, tried in the browser 31 Dec |
| A PDF that starts a program, or opens to more than 100 MB (also when packed twice) | "Not safe to open", credit back | PASS |
| 3 such files in 24 hours, also after deleting the reports | Uploads stop for an hour. 6 in a day: for 24 hours. A right statement starts the count again | PASS |
| Web code inside a statement (customer or party name) | Shown as plain text, nothing is run or fetched | PASS |
| Database commands typed as a name, broken letters, very long text | Stored as plain text, or refused | PASS |
| A file that never finishes reading | Stopped after 15 minutes, credit back | PASS |
| Wrong password 3 times | Failed, credit back, password deleted | PASS |

## Keeping data safe

| What we checked | Result | |
|---|---|---|
| Uploaded file is deleted after the report, or after 24 hours | Yes | PASS, LIVE (after the report) |
| Report PDF and its numbers are deleted after 180 days | Yes | PASS |
| Files sent with an old link, known to no statement | Deleted within about 15 minutes | PASS |
| The program that opens strangers' files does not get our keys, Claude's included | Yes. It can only send Analyser's own questions, through the worker, within the day's limit | PASS |
| A file that takes that program over (`worker/tests/test_closed.py`) | No internet, no other folder, no key. It cannot name another person's report, and nothing stays running for the next file | PASS on Ubuntu in Docker (`worker/tests/linux.sh`), and `check.sh` on the server |
| Web code that does reach the printed page | The report's printer has no network and runs no scripts | PASS |
| On the server it cannot look them up in the worker itself, or read the bot's folder | Built. Checked by `worker/server/check.sh` and by hand on the server | To do on the server |
| Our keys or passwords in the code or its history | None found | Checked 26 Dec |
| Known holes in the API's and database tools' packages (`npm audit`) | None | Checked 26 Dec |
| The tests notice when a safety rule is removed | Yes, tried with 2 rules | Checked 26 Dec |

## OPEN

| Risk | What to do | When |
|---|---|---|
| The website and the worker on their final servers, with two real people | Repeat `live.mjs`, and click through by hand | 1F, 3D |
| A flood of requests. **Online the limit is weak:** of 2,000 in 2 minutes only 292 were refused, because Cloudflare counts roughly. Uploads, readings and payments have their own exact limits in the database. The risk is using up the free plan's 100,000 requests a day, after which the site stops until the next day | Our own domain with Cloudflare's firewall rule, and a warning when it gets busy | Before launch |
| The worker and the Telegram bot using up the server together | The shared lock is written, and tried with the test bot on Windows. Still to do: the same on the Linux server, and the memory limit | 1F |
| One slow file can keep everyone else waiting up to 15 minutes | Measure real files, then lower the limit. 1,500 entries took under 45 seconds here | 1F |
| Files filling Supabase's free storage | Watch it, and send ourselves a warning | 1F |
| Known holes in the Python packages | Check, and check all packages regularly | 1F |
| Real Razorpay: test payment, cancelled, failed, refunded | Razorpay test mode | 1G |
| Refunded money: the credits are not taken back by themselves | Decide the rule, then build | 1G |
| Account deleted just after opening a payment page, then paid | Refund by hand in Razorpay | 1G |
| People can also make an account with email and password by calling Supabase directly | Switch it off if we keep Google only. `live.mjs` signs in with a password, so change it then | Sign-in |
| Google lets only our test users in, and shows the `supabase.co` address | Publish the Google app, and add our name | Before launch |
| Many throwaway email accounts for free credits | Emails must be confirmed; limit sign-ups | Sign-in |
| Guessing someone's sign-in password | Supabase limits and a strong password rule | Sign-in |
| The website itself: buttons switched off after a click, text shown safely | Test when it is connected | 3D |
| Restoring the database after an accident | Backups, and try one restore | Before launch |
| Cloud's own privacy policy, terms and refund policy | Write and publish | Before launch |
| The code is public | Make the repo private | Before launch |

## Run it again

After `npm install` in `db/` and `api/`, and with `Analyser` next to this repo:

```bash
npm --prefix db test
npm --prefix api test
node --test --test-timeout=110000 secure/tests/full.test.mjs   # everything together, about 90 seconds
node --test secure/tests/sign-in.test.mjs
cd worker && ../../Analyser/.venv/Scripts/python -m pytest tests
```

On the real Supabase, about 1 minute. It needs `SUPABASE_SECRET_KEY` in `.env`, and it refuses to run once the project has real reports:

```bash
node secure/tests/live.mjs
API_URL=http://127.0.0.1:8787 node secure/tests/live.mjs   # through `npm run dev` in api/, or the address on Cloudflare
```
