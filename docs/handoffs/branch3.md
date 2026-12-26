# Notes: branch3 (friend)

Newest first. Only branch3 edits this file.
Start each line with DONE, WAITING or REQUEST, then the step.
# Upload-first prototype

The reference-inspired frontend is in `design/branch3/prototype/`. It opens on PDF upload, then shows the workspace after a PDF is chosen. `npm run build` passes. The branch ownership check passes. Integration into `web/` waits for branch1's website starter and ownership handoff.

DONE: step 3B first screen. The upload-first design is now in `web/` using React, Vite and TypeScript. It reads the account, workspace, file limits and error text from `contracts/`. PDF or Excel selection opens the default workspace. Menu includes Reports and feature pages load automatically. `npm run build` passes. The API flow and remaining sample-data screens are step 3C and 3D work.

DONE: step 3C sample-data main flow. Added sign-in preview, workspace list and overview, statement states and selection, zero-credit preview, and a single-report screen. All report, Settings, Credits, and Billing pages remain with branch2. Tests: `npm run build` passed, `bash scripts/check-owners.sh` passed, and the statement-to-report flow opened in the browser. Next: step 3D waits for step 1F from branch1. Tell everyone to pull `main` after this PR is merged.

