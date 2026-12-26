# Rules for coding agents

Read `FRONTEND_BUILD_PLAN.md` before any work. Section 6 lists who owns each file; section 8 has the Git rules.

- Branch `hari`: Hari's agent (Codex), frontend. Branch `roshan`: Roshan's agent (Claude), backend and shared files.
- Check the current branch first. Edit only files that branch's person owns. If you need a change in another file, stop and write the request in the PR or your handoff note.
- Merge `origin/main` into your branch before starting. Never push to `main`, force-push, squash or rebase.
- `contracts/` is the source of truth for the API once it exists. Do not invent endpoints, fields or statuses.
- Hari does not edit `package.json` or the lockfile. Ask Roshan to add packages.
- Do not build chat, teams, invitations or roles. Do not choose a final theme.
- Do not start a task whose decisions in section 2 are still open.
- Never commit or paste real statements, reports, passwords or keys. Use invented sample data.
- Report which tests you ran and their real results.
