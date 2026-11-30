# LLM handoff: Southern Leyte Recruitment Portal

**Handoff date:** 2026-11-30  
**Repository:** `C:\Users\wayan\Desktop\Workspace\JAVASCRIPT\final`  
**Branch / last commit:** `master` / `a80014d` (`merge application if applied more than 1`)  
**Working tree:** has uncommitted edits; see [Current uncommitted work](#current-uncommitted-work).

## Read this first

This file is the current implementation handoff for an LLM continuing the repository. Read it, then inspect `AGENTS.md`, the relevant portions of `PROJECT_SPEC.md`, and the actual code before changing behavior. `PROJECT_SPEC.md` contains original requirements, but several implementation details have since changed; discrepancies are recorded below. `turnover.md` is an older handoff and is superseded by this file.

This handoff was initially prepared as a documentation task. Follow-up requests then changed the evaluator review queue and schedule-date UI. No tests, lint, or build commands have been run in this session. Some uncommitted changes listed below predated the handoff; all are still part of the current working tree and should be reviewed rather than discarded.

## Current state at a glance

- This is a working Next.js and Supabase recruitment portal with applicant, evaluator, document-reviewer, HR, SDS, ASDS, and Super Admin workspaces.
- The repository contains **80 Supabase migrations**. The latest migration file is `supabase/migrations/20261129053415_allow_multiple_application_positions.sql`.
- Core user workflows are implemented. Remaining work is mainly to verify current evaluator queue filtering and schedule-date UI, reconcile stale requirements, apply and verify recent migrations locally, and complete authenticated QA.
- Do not assume the local database has all 80 migrations applied. Its state was not inspected for this handoff.

## Instructions for the next coding agent

- The repository `AGENTS.md` warns that this is Next.js **16.4.5** with breaking differences from older conventions. Before writing code, read the relevant guide under `node_modules/next/dist/docs/` resolved from the repository. The app uses `src/proxy.ts`; do not copy old middleware examples without checking the local guide.
- `PROJECT_SPEC.md` records the user's strict development workflow: show a Markdown phase/subtask checklist before code, work one subtask at a time, and ask before starting a new phase. Follow it where it applies, along with later user instructions.
- Keep source files below 500 lines per the project rules. Prefer existing controls in `src/components/form/`, shared UI in `src/components/ui/`, helpers in `src/utils/`, and Tailwind semantic theme tokens.
- Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. Never include secret values from `.env.local` in docs, output, or client code.
- For Supabase-related implementation work, read `.agents/skills/supabase/SKILL.md`; read `.agents/skills/supabase-postgres-best-practices/SKILL.md` before schema, migration, RLS, index, or trigger changes.

## Product and architecture

The portal supports recruitment from applicant registration and document submission through evaluation, hiring, executive review, and printable PDS access. Applicants have an `APP-####` applicant number. Reviewer-facing application and document workflows should use anonymized views and must not query or expose applicant identity fields. HR identity access follows the current implementation rule described below.

### Stack and conventions

- Next.js 16.4.5 App Router, React 19.3, TypeScript, Tailwind CSS v4.
- Ant Design 6, React Hook Form, Yup, Heroicons, dayjs.
- Supabase Auth, Postgres, RLS, private Storage; browser/server clients are under `src/lib/supabase/`.
- Yarn is the package manager (`yarn.lock`). Available package scripts: `yarn dev`, `yarn build`, `yarn start`, `yarn lint`, and `yarn admin:create`.
- There is no configured unit, integration, or E2E test script in `package.json`.

### Roles present in code

`src/constants/roles.ts` defines `APPLICANT`, `EVALUATOR`, `DOCUMENT_REVIEWER`, `HR`, `SDS`, `ASDS`, and `SUPER_ADMIN`. Role homes are in `src/lib/auth/role-routing.ts`; role navigation is in `src/constants/navigation.ts`. Invitations, assignments, and role routing should be checked against the live code and migrations because the original spec lists fewer roles.

### Implemented workflows

- **Authentication and administration:** applicant registration/login; invite acceptance for staff roles; role-based routing; first-login PDS guard; invitation management; Super Admin evaluator assignment/reassignment.
- **Applicant:** 11-step versioned PDS wizard with autosave and server-side step progression; submitted-profile view; job browsing; applications; private document uploads and review status; notifications. Applicants may now submit applications for multiple positions in one posting. Their application list groups entries by posting and shows progress per position.
- **Documents:** Document Reviewer queue and applicant-number-based review; verified document locking; resubmission/replacement flow; required-document checks before applying; OCR-related extraction and saved document values; training certificate hours and links to PDS training.
- **Evaluator:** anonymized queue and application review; position criteria and scoring; assessment scheduling/scoring; confirmed document metrics; review assignment logic; notifications. Reviewers must use anonymized views and avoid names, addresses, original filenames, and identity tables.
- **HR:** posting management, position selection, configurable posting requirements/scoring, position criteria, applicant review, hiring/capacity handling, and printable four-page CS Form 212 PDS. Identity and printable PDS access are currently implemented after the applicant is marked `HIRED`, as a working default.
- **SDS / ASDS:** staff posting/application review and decision workflows under `/sds` and `/asds`.
- **Shared UI:** responsive app shell, dark/light/system theme, reusable forms, shared loading/error/empty states, notifications, keyboard focus styling, reduced-motion handling.

### Data and security rules to preserve

- PDS records are versioned. A new draft must not replace the last submitted PDS shown to reviewers until the draft is submitted.
- Role checks exist in `src/proxy.ts`, server contexts/actions, and database RLS. Do not rely on UI hiding for authorization.
- Applicant identity is separated from reviewer-visible data using RLS and anonymized views. Views, server actions, signed document URLs, search parameters, notifications, and logs must also be checked for leaks.
- Applicant documents are in a private bucket under opaque storage keys. Use authorized, short-lived signed URLs; do not expose original filenames to evaluators.
- Service-role access belongs only in server code and must follow an authorization check before reading protected identity/PDS data.
- Database workflows enforce application eligibility, evaluation/hiring rules, available posting capacity, and notification side effects. Inspect the relevant RPCs/triggers before replacing app-level flows.

## Code map

- `src/app/`: App Router pages, route-local actions, schemas, and components.
- `src/app/(auth)/`: login, registration, invite acceptance.
- `src/app/applicant/`: PDS, jobs, applications, documents, dashboard, notifications.
- `src/app/document-reviewer/`: document review queue and applicant/document views.
- `src/app/evaluator/`: review queue, application review, documents, schedules.
- `src/app/hr/`: dashboard, postings, criteria, application review and printable PDS.
- `src/app/sds/`, `src/app/asds/`: executive posting/application/decision pages.
- `src/app/admin/`: invitations and evaluator assignments (Super Admin).
- `src/components/form/`, `src/components/ui/`, `src/components/layout/`: shared UI.
- `src/lib/auth/`, `src/lib/supabase/`: role/session contexts and Supabase clients.
- `src/utils/`, `src/constants/`, `src/types/`: helpers, options, generated/shared types.
- `supabase/migrations/`: ordered imperative schema, policy, view, and workflow migrations. `supabase/seed.sql` seeds global document types.
- `scripts/`: local migration, type generation, local admin/demo seed, and local RLS verification utilities. See `README.md` before running them.

## Current uncommitted work

These changes were present before this handoff was written:

| File | Change in progress |
|---|---|
| `src/app/evaluator/reviews/page.tsx` | Loads positions for the selected posting, filters by selected position/status, and defaults to the first sorted position when a posting has multiple positions but no valid position is selected. |
| `src/app/evaluator/reviews/components/PositionFilter.tsx` | Ant Design position select with no “All positions” option; updates the queue URL while preserving status. This file is currently untracked. |
| `src/app/evaluator/reviews/queue.ts` | Adds position-aware queue and application URL builders. |
| `src/app/evaluator/reviews/components/ReviewQueueList.tsx` | Adds the position filter and preserves it through pagination and review links. |
| `src/app/evaluator/applications/[id]/page.tsx` | Applies selected position to applicant navigation and return links. This page is currently 501 lines, one line over the project limit; split a component/helper as needed while finishing this work. |
| `src/app/applicant/applications/components/ApplicationList.tsx` | Changes the multi-position application list layout to show one compact row per position. |
| `src/app/evaluator/evaluation-schedules/page.tsx` and `src/app/evaluator/evaluation-schedules/components/ScheduleDateFilter.tsx` | Adds an assessment date picker to the schedule page. It defaults to Philippine today, uses a read-only text input with calendar selection, and preserves applicant lookup parameters when the date changes. |

These edits are **not verified**. In `reviews/page.tsx`, remove the temporary `console.log(queuePageResult)` before considering the work ready. The queue page filters its database view by position title and track, while the detail page also uses the position ID; verify behavior when two positions share a title/track and consider filtering by a stable position ID end-to-end. Check that default and manually selected positions survive pagination, Previous/Next applicant navigation, return-to-queue links, and applicant-number lookup. Review the compact applicant list at narrow widths and confirm status/schedule text remains readable. Check schedule-date changes, current-day default, read-only typing, and lookup query preservation in a browser.

## Open work, in priority order

1. **Finish the uncommitted evaluator position-filter work.** Resolve the stable-ID vs title/track filtering question, remove the debug log, preserve filter state on every navigation path, and review affected empty/error states. Then run the appropriate checks when asked/authorized.
2. **Reconcile requirements and docs with implementation.** `PROJECT_SPEC.md` and `turnover.md` predate the additional roles and workflows. Update the original spec after confirming intended behavior; do not silently change recorded decisions.
3. **Apply and verify local Supabase migrations.** Confirm the intended local project is running, apply migrations using documented local scripts, refresh generated database types if needed, and run `node scripts/verify-local-rls.mjs`. Never point local demo seed scripts at production.
4. **Complete Phase 8 security and responsive audit.** The spec still marks the all-route responsive audit (8.1) and role-based anonymity/RLS audit (8.2) open. Cover authenticated Applicant, Document Reviewer, Evaluator, HR, SDS, ASDS, and Super Admin flows at mobile/tablet/desktop sizes. Inspect URLs, views, notifications, logs, document names, and storage access for identity leakage.
5. **Accessibility and release checks.** Authenticated screen-reader/keyboard review, full-route viewport review, and Lighthouse/visual regression remain open in `UI_UX_MODERNIZATION.md`. The package has no test runner configured.
6. **Reconfirm current lint/build status.** `turnover.md`/`CHANGELOG.md` record a passing build and some earlier public-route checks from November 7, but later code and migrations have landed since then. The old handoff reported known full-lint failures; rerun and record current output instead of assuming those results still apply.

### Open product decision

The original spec says it is awaiting confirmation whether HR should see applicant identity only after hiring. The implementation uses that default: `HIRED` unlocks the printable PDS. Treat it as an assumption until the user confirms it. Preserve identity protection while it remains unresolved.

## Documentation drift to account for

The following original-spec details no longer match the current tree and should be reconciled deliberately:

- `PROJECT_SPEC.md` lists only Applicant, Evaluator, Document Reviewer, HR, and Admin-level behavior incompletely; code also contains `SDS`, `ASDS`, and `SUPER_ADMIN` roles and routes.
- The original application model says one application per applicant per job. The November 29 migration removes that unique constraint and allows one application per position in a job. `apply_to_job_positions_with_review_status` accepts an array of position IDs.
- The spec decision that any evaluator may review any applicant without assignments is stale against round-robin assignment and Super Admin reassignment code/migrations.
- The spec uses `ADMIN` in places where the current role constant is `SUPER_ADMIN`.
- The spec and old handoff do not fully describe position-specific scoring/configuration, assessment schedules, OTP registration, applicant document resubmission, special orders, or SDS/ASDS workflows.
- `PROJECT_SPEC.md` contains older route/security statements. Current route protection is in `src/proxy.ts` plus server-side and database checks.

Check actual SQL, actions, and UI before updating the spec; migration names are a guide, not a substitute for reading behavior.

## Local development and verification commands

Use the repository `README.md` as the setup source. In brief: Node.js 20.9+, Yarn, local Supabase CLI, `.env.local` populated from `supabase status --output env`, migrations/seed via `node scripts/migrate-local.mjs`, then `yarn dev`. Local admin and synthetic demo seeding are separate scripts. Keep all credentials out of this document.

Useful commands (not run for this handoff):

```bash
yarn lint
yarn build
node scripts/generate-database-types.mjs
node scripts/verify-local-rls.mjs
```

Run database verification only after confirming the local Supabase target and migration state. The deployment guidance is in `README.md`; production admin creation and schema deployment must use the approved production process, not local seed utilities.
