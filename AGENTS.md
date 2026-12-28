# Repository Instructions

- Do not use subagents or delegate tasks to other agents. Perform all work directly in the primary agent session.
- Use `/Users/parker/Projects/koko-backend-gold` for all FreeReader backend work; do not use `koko-backend`.
- Deploy `koko-backend-gold` by committing and pushing changes, not with the Railway CLI.
- The OCR worker is not configured for GitHub deployment; deploying it with the Railway CLI is allowed.

## Frontend deployment checks

- The frontend is hosted on Railway service `freereader-frontend` (`www.freereader.io`). Vercel is no longer used; do not use the Vercel CLI or Vercel project.
- Deploy by committing and pushing changes to `main`; do not deploy with the Railway CLI.
- After pushing, check the Railway commit status with `gh api repos/fatherGoose1/freereader-frontend/commits/<sha>/status --jq '{state,total_count,statuses}'`. Confirm the `FreeReader - freereader-frontend` Railway status succeeds and `https://www.freereader.io` is serving the new deployment. If the status is missing or failed, inspect the Railway service directly.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
