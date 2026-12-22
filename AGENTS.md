# HeimspielRadar Agent Operating Guide

Universal operating rules and context pointers for all agents working in this repository.

---

## 1. Worktree Isolation, PRs, Merge Queue & Deployments

1. **Dedicated Git Worktrees**:
   Keep the root repository (`/Users/dimi/Documents/git/sundayleague`) untouched so running local services never restart. Perform all branch creation, edits, builds, and tests inside `.worktrees/<slug>`:
   ```bash
   git fetch origin main
   git worktree add .worktrees/<slug> -b <type>/<slug> origin/main
   ln -s ../../node_modules .worktrees/<slug>/node_modules
   test -f .env.local && ln -s ../../.env.local .worktrees/<slug>/.env.local
   ```
   Follow [`.agents/skills/resolve-issue/SKILL.md`](.agents/skills/resolve-issue/SKILL.md) for GitHub Issues and [`.agents/skills/review-pr/SKILL.md`](.agents/skills/review-pr/SKILL.md) for PR reviews.

2. **GitHub Merge Queue & Cleanup**:
   - Enable auto-merge on PRs with `gh pr merge "$PR_URL" --squash --auto` (do **NOT** pass `--delete-branch`; the GitHub Merge Queue manages branch deletion).
   - Clean up temporary worktrees after pushing/merging: `rm -rf .worktrees/<slug> && git worktree prune`.

3. **Kanban Board (GitHub Issues Only)**:
   - Update the [**HeimspielRadar Kanban Board**](https://github.com/orgs/heimspielradar/projects/1) (`Todo` ➔ `In Progress` ➔ `PR` ➔ `Done`) when picking up or resolving tracked GitHub Issues (`gh issue edit` / `gh project item-add 1 --owner heimspielradar --url ...`). Skip board bookkeeping for ad-hoc chat fixes/PRs without an issue.
   - Issues labeled `needs:grill-me` require an interactive alignment session before implementation.

4. **Deployments**:
   - **Frontend (`apps/frontend/`)**: Automatically deploys to Cloudflare Pages on merge to `main`.
   - **Backend (`apps/backend/`, `drizzle/migrations/`)**: Deployed to the Raspberry Pi via `npm run docker:deploy-pi` (`scripts/deploy-pi.sh`) when backend changes need to go live.

5. **Execution Environment**:
   - Run tasks locally by default. Remote execution scripts (`scripts/spawn-remote-agent.sh`) are optional and only used on explicit request.

---

## 2. Context Pointers & Co-Change Couplings

- **Coding Standards & Invariants**: Consult [**`CODING_STANDARDS.md`**](CODING_STANDARDS.md) (Oxlint `anti-slop` rules, `100dvh` mobile viewport lock, `isolate z-0` map stacking context, `Europe/Berlin` kickoff timezone, chronological match sorting).
- **Domain Glossary**: Consult [**`GLOSSARY.md`**](GLOSSARY.md) for canonical domain terms (*Heimspiel*, *Match*, *Venue*, *Radius*, *Map Spike*).
- **Architecture Decision Records**:
  - [`docs/adr/0001-monolith-static-serving.md`](docs/adr/0001-monolith-static-serving.md): Monolithic static asset serving via NestJS backend.
  - [`docs/adr/0003-maplibre-consolidation.md`](docs/adr/0003-maplibre-consolidation.md): Consolidation on MapLibre GL and `useMapViewModel`.
- **README Maintenance**: Update [`README.md`](README.md) in the same PR when implementing major architectural changes, new public APIs, or deployment changes.
- **Co-Change Couplings**:
  - **Database Schema (`apps/backend/src/app/database/schema.ts`)**: `DatabaseModule.onModuleInit` runs SQL migrations from `drizzle/migrations/` on startup. Always run `npm run db:generate && npm run db:check` after editing `schema.ts`.
  - **Map (`apps/frontend/src/components/map/`)**: MapLibre GL is canonical. Business/geometric logic lives in `useMapViewModel.ts`; `MapLibreEngine.tsx` is a declarative view adapter.
  - **Match Filtering (`apps/backend/src/app/matches/matches.service.ts`)**: Keep client-side sample fallback in `apps/frontend/src/lib/use-matches.ts` in lockstep when changing filter semantics.
  - **Match Tiles & Navigation (`apps/frontend/src/components/matches/MatchTile.tsx`, `TopMatchBadge.tsx`)**: Canonical match presentation (`variant="card"` in `MatchList`, `variant="row"` in `VenueModal`). Clicking a match opens `/matches/:id`; `data-action="show-on-map"` jumps to the venue on the map.
  - **Stats & Hubs (`/leagues/:id`, `/teams/:id`, `/players`)**: League tables/simulator, team scouting/profiles, and player search/comparison share backend DBB stats services (`apps/backend/src/app/leagues/` & `players/`).
  - **PWA & Caching (`apps/frontend/public/_headers`, `vite.config.ts`, `ReloadPrompt.tsx`)**: `/sw.js` and `/sw-push.js` must stay `no-cache, no-store, must-revalidate` in `_headers`; `vite-plugin-pwa` uses `registerType: 'autoUpdate'` with `skipWaiting` & `clientsClaim`; `<ReloadPrompt />` is mounted globally in `AppContent`.
  - **Push & Matchday Sync (`apps/frontend/public/sw-push.js`, `apps/backend/src/app/push/`)**: Web Push notifications and 30-min matchday sync handle rescheduled/early-played games.

---

## 3. Pre-PR Quality Gates

Run all applicable gates inside `.worktrees/<slug>` before committing:
- `npx oxlint` (0 errors, 0 warnings)
- `npm run typecheck` (Backend & Frontend TypeScript check with 0 errors)
- `npm run db:check` (when `schema.ts` or `drizzle/migrations/` is modified)
- `npm run lockfile:check` (when `package.json` or `package-lock.json` is modified)
- `npm run test:backend` & `npm run test:frontend`
- `npm run build`
- **Targeted Playwright E2E** (when `apps/frontend/` interaction flows are modified): Run the relevant spec(s) on a dedicated port, e.g. `PLAYWRIGHT_PORT=42<port> npx playwright test e2e/<spec>.spec.ts`.
- **No PR Screenshots**: Do **not** capture or upload screenshots to `pr-assets` for PRs. (`scripts/capture-pr-screenshot.mjs` is strictly an opt-in debugging tool used only when explicitly requested.)
