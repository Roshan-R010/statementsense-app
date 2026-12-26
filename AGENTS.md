# Rules for every coding agent

Three people, each with an AI agent, build this app at the same time. Your branch tells you who you are.

| Branch | Person | Work | Prompt |
|---|---|---|---|
| `branch1` | Roshan | Backend and contract | `prompts/branch1.md` |
| `branch2` | Hari | Billing and settings (later) | `prompts/branch2.md` |
| `branch3` | Roshan's friend | Main look, sign-in, main page, workspaces, report | `prompts/branch3.md` |

## Start of every session

1. Run `git branch --show-current`. If it is `main` or not your person's branch, stop and say so.
2. Run `git pull`, then `git fetch origin`, then `git merge origin/main`.
3. Read your prompt file and section 7 of `FRONTEND_BUILD_PLAN.md`.
4. Read everyone's latest notes, even if not merged yet: `git show origin/branch1:docs/handoffs/branch1.md` (same for 2 and 3).
5. Find your next step. Check that everything in its "Waits for" is **merged into `main`**. A person's approval counts when your person confirms it.

## If you have to wait

Do not guess, and do not build the other person's part. Say this to your person, filled in:

> **WAITING: step 3D needs step 1F from Roshan (branch1). Please message Roshan. Meanwhile I can do: ...**

Write the same line in your notes file and push it. If nothing else can be done, say that too.

## When you finish a step

Say this, filled in, and write it in your notes file:

> **DONE: step 3C. Next: 3D can start once 1F is merged. Tell everyone to pull `main` after the PR is merged.**

## Files: never touch another person's

- `.github/owners.txt` lists who owns each folder. If a file is not yours, do not edit, rename, move or reformat it.
- Need a change there? Write `REQUEST for branch1: ...` in your notes, push, and tell your person who to message.
- Before every commit run `bash scripts/check-owners.sh`. If it says STOP, undo those changes.
- Only the owner of `web/package.json` adds website packages. Everyone else sends a REQUEST.

## Git

- Push only to your own branch. Everything reaches `main` by pull request.
- Merge with **Create a merge commit**. Never squash, rebase or force-push. Keep the branch afterwards.
- If a merge conflict appears, stop and tell your person. The file's owner decides.

## Product rules

- `contracts/v2/` is the only truth for requests, responses, statuses and errors. Never invent any. The files directly in `contracts/` are the old version.
- Follow the design PDF. Ask your person for it if you do not have it.
- No chat, teams, invitations or roles.
- Never commit or paste real statements, reports, passwords or keys. Use invented sample data.
- Say which tests you ran and their real results.
