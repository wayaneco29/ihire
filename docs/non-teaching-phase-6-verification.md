# Non-teaching Phase 6 verification

Verified locally on 2026-12-17. The test fixtures use transactions and roll back their accounts, postings, documents, and applications. Production data and migrations were not changed.

## Coverage and results

| Check | Evidence | Result |
|---|---|---|
| Fresh applicant, teaching only | `non_teaching_phase6.sql` creates a verified applicant account, submitted PDS, required documents, then submits to a school | Pass |
| Fresh applicant, non-teaching only | Same fixture submits a new applicant directly to Division Office without a school | Pass |
| One applicant, both tracks | Same fixture submits two independent applications with one PDS and shared documents; Phase 4 fixture also checks evidence version preservation | Pass |
| Staff onboarding and role management | Phase 6 creates two invited assessor accounts, pauses one independently, then revokes its assessor role while the other remains authorized | Pass |
| Routing and account pause | `node scripts/verify-assessor-routing.mjs` checks an authenticated active assessor's workspace and a paused assessor's redirect to sign-in | Pass |
| Scoring and finalization | Phase 5 and 6 fixtures verify assignment isolation, all eight criteria, maximums, score changes, qualification threshold, verified attached documents, lead-only finalization, and result/status/notification synchronization | Pass |
| Unauthorized staff access | Phase 6 checks school staff, document reviewer, and Super Admin cannot read or score an unrelated Division Office case; Phase 2 checks role removal and inactivity | Pass |
| Ranking and profile versions | Phase 3 checks profile snapshots; Phase 5 checks CAR rank and score total | Pass |
| Teaching regression | `school_qualification_guards.sql`, `job_posting_drafts.sql`, and the Phase 2/4 mixed-track fixtures | Pass |
| Application build and static checks | `npm run build`, `npx tsc --noEmit`, `npm run lint` | Pass; lint has 35 warnings and no errors |

The local security advisor reports 25 `security_definer_view` findings. These include existing views and the Phase 2 Super Admin role listing view. The role listing view checks Super Admin access; the findings still warrant a separate view-security review before production deployment.

## Reproduce locally

Run the SQL fixtures against the local Supabase database in migration order. For example:

```powershell
Get-Content -Raw supabase/tests/non_teaching_phase6.sql | docker exec -i supabase_db_final psql -1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1
node scripts/verify-assessor-routing.mjs
npm run build
npx tsc --noEmit
npm run lint
supabase migration list --local
supabase db advisors --local --type security
```

The routing script requires the app on `http://localhost:3000` and local credentials in `.env.local`. It creates one local Auth account and deletes it in `finally`.

## Deployment requirements and limitations

1. Confirm the actual non-teaching positions, qualification standards, document requirements, eight-criterion rubrics, minimum scores, handling of missing performance ratings, rounding, and tie rules with the Division Office. The sample CAR is a configurable 100-point example, not an approved rubric.
2. Confirm who checks physical originals, who authorizes corrections or reassessments, and the official CAR fields for background investigation, appointment, probation, and district. Those fields remain outside the score.
3. Review the security advisor's view findings and apply the new migrations in timestamp order in staging before production. Test invitation acceptance, assessor pause, applicant submissions, scoring, CAR export, SDS hiring, and the teaching workflow against staging accounts.
4. Application document evidence is pinned for submissions made after the Phase 4 migration. Older application rows have no reconstructed historical document snapshot; review them before using the new Division Office assessment workflow.
5. Production migrations and deployment remain pending. Local SQL and route tests do not replace a user acceptance pass with actual uploaded documents and the approved scoring rubric.
