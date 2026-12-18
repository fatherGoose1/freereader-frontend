# Repository Instructions

- Do not use subagents or delegate tasks to other agents. Perform all work directly in the primary agent session.
- Use `/Users/parker/Projects/koko-backend-gold` for all FreeReader backend work; do not use `koko-backend`.
- Deploy `koko-backend-gold` by committing and pushing changes, not with the Railway CLI.
- The OCR worker is not configured for GitHub deployment; deploying it with the Railway CLI is allowed.

## Frontend deployment checks

- The frontend is hosted on Railway service `freereader-frontend` (`www.freereader.io`). Vercel is no longer used; do not use the Vercel CLI or Vercel project.
- Deploy by committing and pushing changes to `main`; do not deploy with the Railway CLI.
- After pushing, check the Railway commit status with `gh api repos/fatherGoose1/freereader-frontend/commits/<sha>/status --jq '{state,total_count,statuses}'`. Confirm the `FreeReader - freereader-frontend` Railway status succeeds and `https://www.freereader.io` is serving the new deployment. If the status is missing or failed, inspect the Railway service directly.
