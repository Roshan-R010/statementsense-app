# Contract, version 1 (old)

> **Use [version 2](v2/README.md).** This one stays only so that pages already built on it keep working. branch1 deletes it when no page uses it.

What the website and backend send each other. **The backend is not built yet**: build screens with `samples.ts`. Only branch1 edits this folder. Need a change? Write a REQUEST in your notes.

- `types.ts`: every shape, status, error and limit
- `samples.ts`: invented data for every status and error

## Rules

- **Sign-in:** the website signs in with Google through Supabase and sends `Authorization: Bearer <access token>` with every request. Never put a Supabase secret key in the website.
- **Success:** the response is the JSON shown below. **Failure:** status 4xx or 5xx, and an `ApiError`.
- **Waiting for work:** ask again every 3 seconds, then every 10 seconds after one minute. Stop when the status stops changing: `needs_password`, any `ready`, `failed`, `removed` or `file_removed`.
- **Credits:** starting an upload needs 1 available credit but does not use it. Making a report holds 1. It is charged when the report is ready, and returned if it fails.

## Requests

| Request | Send | Get back |
|---|---|---|
| `GET /api/account` | | `Account` |
| `DELETE /api/account` | | nothing |
| `GET /api/workspaces` | | `Workspace[]` |
| `POST /api/workspaces` | `CreateWorkspace` | `Workspace` |
| `PATCH /api/workspaces/:id` | `CreateWorkspace` | `Workspace` |
| `DELETE /api/workspaces/:id` | | nothing |
| `GET /api/workspaces/:id/statements` | `?cursor=` | `Page<Statement>` |
| `POST /api/workspaces/:id/statements` | `StartUpload` | `StartedUpload` |
| `POST /api/statements/:id/uploaded` | | `Statement` |
| `GET /api/statements/:id` | | `Statement` |
| `POST /api/statements/:id/password` | `GivePassword` | `Statement` |
| `POST /api/statements/:id/retry` | | `Statement` |
| `POST /api/statements/:id/support` | | nothing |
| `DELETE /api/statements/:id` | | nothing |
| `POST /api/workspaces/:id/reports` | `MakeReport` | `Report` |
| `GET /api/reports` | `?workspaceId=&cursor=` | `Page<Report>` |
| `GET /api/reports/:id` | | `Report` |
| `GET /api/reports/:id/file` | | `ReportFile` |
| `DELETE /api/reports/:id` | | nothing |
| `GET /api/credits` | `?cursor=` | `Page<CreditTransaction>` |
| `GET /api/packs` | | `CreditPack[]` |
| `POST /api/payments` | `StartPayment` | `StartedPayment` |
| `GET /api/payments` | `?cursor=` | `Page<Payment>` |
| `GET /api/payments/:id` | | `Payment` |

## Uploading a file

1. `POST /api/workspaces/:id/statements` with the name and size. On the first screen, use `account.defaultWorkspaceId`, so nobody has to create a workspace first.
2. Send the file itself to `uploadUrl` with `PUT`. Show the progress.
3. `POST /api/statements/:id/uploaded`. The status becomes `queued`.
4. Ask for the statement until it is ready, then offer **Make report (uses 1 credit)**.

`/support` sends a failed statement to our team. Ask the user to agree first: a person will see the file.
