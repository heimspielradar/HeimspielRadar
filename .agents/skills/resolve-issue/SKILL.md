---
name: resolve-issue
description: Autonomous GitHub Issue resolution protocol using isolated git worktrees. Use when assigned a GitHub issue to implement, test, commit, and submit as a Pull Request.
---

# Issue Resolver Protocol (Worktree-Isolated)

Execute all branch creation, file edits, builds, and tests inside an isolated Git Worktree under `.worktrees/issue-<id>` so the root repository (`/Users/dimi/Documents/git/sundayleague`) and any running local processes remain untouched.

---

## 1. Lifecycle Tagging & Worktree Setup

1. **Update GitHub Issue Label & Sync Kanban Board**:
   Add issue to [**HeimspielRadar Kanban Board**](https://github.com/orgs/heimspielradar/projects/1) (GitHub Project #1):
   ```bash
   gh issue edit <issue-id> --add-label "in-progress" --remove-label "blocked,ready"
   gh project item-add 1 --owner heimspielradar --url "https://github.com/heimspielradar/HeimspielRadar/issues/<issue-id>"
   ```
2. **Read Issue Context**:
   ```bash
   gh issue view <issue-id>
   ```
3. **Create Dedicated Git Worktree**:
   ```bash
   git fetch origin main
   git worktree add .worktrees/issue-<issue-id> -b feat/issue-<issue-id>-<slug> origin/main
   ln -s ../../node_modules .worktrees/issue-<issue-id>/node_modules
   test -f .env.local && ln -s ../../.env.local .worktrees/issue-<issue-id>/.env.local
   ```
4. **Execution Path**:
   Target all file edits and commands to `/Users/dimi/Documents/git/sundayleague/.worktrees/issue-<issue-id>`.

---

## 2. Implementation & Co-Change Rules

- Read [**`CODING_STANDARDS.md`**](../../CODING_STANDARDS.md), [**`GLOSSARY.md`**](../../GLOSSARY.md), and relevant [**`docs/adr/`**](../../docs/adr/) before writing code.
- **Adding or Updating npm Dependencies Inside a Worktree**:
  Because `node_modules` is symlinked to the root repository, update `package-lock.json` safely without mutating the root `node_modules`:
  ```bash
  rm -f node_modules
  npm install --package-lock-only --ignore-scripts
  npm run lockfile:check
  ln -s ../../node_modules node_modules
  ```
- **Modifying Database Schema (`apps/backend/src/app/database/schema.ts`)**:
  Always generate and verify the Drizzle SQL migration inside the worktree:
  ```bash
  npm run db:generate
  npm run db:check
  ```

---

## 3. Quality Gates (Inside `.worktrees/issue-<issue-id>`)

1. **Oxlint & TypeScript**:
   ```bash
   npx oxlint
   npm run typecheck
   ```
2. **Schema & Lockfile Checks** (when `schema.ts` or `package.json` changed):
   ```bash
   npm run db:check
   npm run lockfile:check
   ```
3. **Unit Tests & Build**:
   ```bash
   npm run test:backend
   npm run test:frontend
   npm run build
   ```
4. **Targeted Playwright E2E** (when `apps/frontend/` interaction flows changed):
   Add or update a Playwright test in `e2e/` and run the relevant spec(s) on a worktree-specific port:
   ```bash
   PLAYWRIGHT_PORT=42<issue-id> npx playwright test e2e/<relevant-spec>.spec.ts
   ```
   *(Do **not** capture or upload PR screenshots unless explicitly requested.)*

---

## 4. Commit, Pull Request & Auto-Merge

From within `.worktrees/issue-<issue-id>`:
1. Stage and commit using Conventional Commits referencing the issue:
   ```bash
   git add .
   git commit -m "feat(<scope>): <concise description> (closes #<id>)"
   ```
2. Push, open PR, enable auto-merge (no `--delete-branch` because of Merge Queue), and add to the Kanban Board:
   ```bash
   git push -u origin feat/issue-<id>-<slug>
   PR_URL=$(gh pr create \
     --title "feat(<scope>): <title> (closes #<id>)" \
     --body "## Summary
   Resolves #<id>.

   ## Changes Made
   - <bullet points of key changes>

   ## Verification
   - [x] \`npx oxlint\` passes with 0 errors
   - [x] \`npm run typecheck\` passes cleanly
   - [x] \`npm run test:backend\` & \`npm run test:frontend\` pass
   - [x] \`npm run build\` passes
   - [x] Targeted Playwright E2E verified (if frontend touched)

   Closes #<id>")
   gh pr merge "$PR_URL" --squash --auto
   gh project item-add 1 --owner heimspielradar --url "$PR_URL"
   ```
3. Clean up the temporary worktree once pushed/merged:
   ```bash
   rm -rf .worktrees/issue-<id> && git worktree prune
   ```
