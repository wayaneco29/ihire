# Non-Teaching Implementation Plan

## Execution rules

- All implementation tasks start unchecked.
- Begin a phase only after the user gives the go signal for that phase.
- Mark a task complete only after its work and relevant verification are complete.
- After each phase, report the results and wait for the next go signal.
- Creating this plan does not authorize starting Phase 1.

## Proposed approach

Use one applicant account with separate applications for each position. An applicant may apply for both teaching and non-teaching using the same PDS and reusable documents, while each application maintains its own requirements, assessment, scores, status, and notifications.

Teaching applications retain school selection. Non-teaching applications skip school selection and route to the division office for assessment.

HR manages criteria profiles per position and hiring track. Published applications retain the criteria version assigned to their posting, even when HR later changes a profile.

### Proposed rating roles and responsibilities

Non-teaching applicants are assessed by authorized division-office assessors or HRMPSB members assigned to the vacancy. Confirm the division's actual authorization process in Phase 1; the supplied CAR image does not establish who may score or finalize results.

| Role | Proposed responsibility |
|---|---|
| Document reviewer | Verify submitted documents. |
| Super Admin | Create and manage multiple staff accounts with the Division Office Assessor role. |
| HR | Configure criteria, publish vacancies, and assign authorized assessors. |
| Division-office assessor | Score every criterion for each assigned applicant. Each application has one assessor. |
| Designated division-office assessment lead | Review and finalize Qualified / Not Qualified assessment results. |
| SDS | Make the final hiring decision after assessment. |

Where suitable, reuse the existing assessment workspace with assignment-based access. School staff handle teaching assessments; designated division-office assessors handle non-teaching assessments. Holding an HR or document-reviewer role alone should not automatically grant scoring or finalization authority.

When an applicant applies to both tracks, route each application to its respective assessors and keep scores and decisions separate. Non-teaching uses a one-to-one application-to-assessor assignment, with one assessor scoring all criteria; it does not average scores across staff.

Add Division Office Assessor as a staff role available in Super Admin's user management. Multiple distinct staff accounts may hold this same role; do not use a shared login or limit the role to one staff member. Role membership establishes eligibility for assessment assignments, while vacancy assignments determine which applications each assessor may score. Finalization authority remains separately controlled under the confirmed division process.

### Non-teaching criteria from the supplied CAR image

| Criterion | Maximum points |
|---|---:|
| Education | 5 |
| Training | 10 |
| Experience | 15 |
| Performance | 20 |
| Outstanding accomplishments | 10 |
| Application of education | 10 |
| Application of learning and development | 10 |
| Potential: written test, BEI, work sample test | 20 |
| **Total** | **100** |

Treat this as a configurable position profile, not a universal rule for every non-teaching position. The image provides maximum points but does not establish all scoring formulas, qualification requirements, or required documents. Resolve those gaps before implementing dependent scoring behavior.

## Phase 1 — Audit and finalize the workflow

- [x] Review existing teaching and non-teaching support.
  - [x] Trace posting creation, application submission, document review, assessment, and ranking.
  - [x] Identify school requirements in database constraints, permissions, and UI.
  - [x] Check how existing criteria profiles and scoring versions work.
- [x] Finalize the implementation design.
  - [x] Define division-office routing and authorized assessors.
  - [x] Confirm who may assign assessors, score criteria, review results, and finalize results under the division's process.
  - [x] Map these responsibilities to existing roles and determine whether additional roles or permissions are needed.
  - [x] Audit Super Admin staff creation, role selection, account updates, and deactivation for the new Division Office Assessor role.
  - [x] Define separate applications for applicants applying to both tracks.
  - [x] Identify missing scoring rules and required documents that the image does not specify.
  - [x] Record audit findings and update this repository checklist.

Phase 1 design decisions confirmed: HR assigns one division-office assessor per non-teaching application; that assessor scores all criteria. A designated division-office assessment lead finalizes qualification, and SDS retains the final hiring decision.

Findings, source references, design, and unresolved decisions: [Phase 1 audit](non-teaching-phase-1-audit.md).

## Phase 2 — Database and application routing

- [x] Support non-teaching applications without a school.
  - [x] Store the division-office destination explicitly.
  - [x] Enforce destination requirements according to hiring track.
  - [x] Update submission functions and access permissions.
  - [x] Store one assessor assignment per division application and provide a server authorization helper. Scoring and finalization enforcement belongs to Phase 5 when those actions are implemented.
  - [x] Prevent assessors from reviewing or scoring their own applications, including accounts with multiple roles, in the assignment and authorization functions.
  - [x] Add Division Office Assessor to the role model and authorization checks, allowing multiple distinct staff accounts with the same role.
  - [x] Ensure inactive staff or staff whose assessor role is removed lose assessment access even if previous assignments remain.
- [x] Keep applications independent.
  - [x] Allow teaching and non-teaching applications under one account.
  - [x] Prevent duplicate submissions for the same posting and position using the existing unique index.
  - [x] Keep statuses, scores, and assessment records separate by application ID.
  - [x] Preserve existing teaching records and behavior.

Phase 2 migration and local fixture validation are complete. Super Admin invitation controls, HR assignment UI, application detail copy, scoring, and finalization are scheduled in Phases 3–5. Production migrations have not been deployed.

## Phase 3 — HR positions, criteria, and postings

- [x] Extend Super Admin staff management for division-office assessors.
  - [x] Add Division Office Assessor to new-account invitations and existing-account role grants.
  - [x] Allow Super Admin to create and manage multiple staff accounts with this role.
  - [x] Include the role in staff lists, role filters, validation, and assessor access pause/resume controls.
  - [x] Route assessor accounts to the division-office entry page after login. The assessment workspace itself is Phase 5.
- [x] Complete non-teaching position configuration.
  - [x] Support position-specific qualification notes and document type requirements.
  - [x] Configure division-office vacancies without school assignments.
- [x] Extend HR criteria management.
  - [x] Clearly separate teaching and non-teaching profiles.
  - [x] Add the image's eight-criterion, 100-point starting profile.
  - [x] Support criterion guidance, manual scoring mode, and editable maximum points.
  - [x] Separate non-teaching scoring and validation from existing teaching-specific automatic formulas.
  - [x] Validate profile totals and criterion maximums. Enforce entered assessor scores against those maximums when Phase 5 adds score entry.
  - [x] Preserve published criteria versions and requirement snapshots when HR makes later changes.
- [x] Update posting review and publication validation for both tracks.
- [x] Let authorized HR users assign, reassign, and remove one division-office assessor for each non-teaching application in a vacancy.

Phase 3 migrations and local SQL fixtures are complete. Non-teaching criteria are manual; the supplied CAR image does not define rating rubrics or Potential subweights. HR can enter guidance, but those official rules must be confirmed before final assessment scoring. Production migrations have not been deployed.

## Phase 4 — Applicant experience

- [x] Adapt the application form to the selected position.
  - [x] Keep school selection for teaching.
  - [x] Skip school selection for non-teaching and show division-office assessment information.
  - [x] Display position-specific requirements before submission.
- [x] Support applicants applying to both tracks.
  - [x] Reuse PDS and eligible documents without merging application decisions.
  - [x] Clearly label each application's track, position, and destination.
  - [x] Update application details, progress, and notifications consistently.
  - [x] Preserve the submitted document versions used for each assessment.

Phase 4 is complete locally. Application evidence is captured for new submissions and resubmissions; older submissions made before this migration have no historical version snapshot. The local Phase 4 fixture verifies mixed-track applications in one posting, position-specific document enforcement, independent destinations, notification context, and version preservation. Production migrations have not been deployed.

## Phase 5 — Division-office assessment and results

- [x] Route non-teaching applications to the appropriate assessment workspace.
  - [x] Keep them out of school-staff assessment queues.
  - [x] Provide track and position filters.
  - [x] Apply the correct criteria profile to each application.
  - [x] Provide a Division Office workspace restricted to authorized vacancy assignments.
  - [x] Keep document verification, scoring, and result finalization as distinct permissions.
- [x] Implement non-teaching scoring and results.
  - [x] Validate scores and calculate totals.
  - [x] Record assessor remarks and score changes.
  - [x] Provide result review and finalization for the designated Division Office assessment lead; SDS retains the hiring decision.
  - [x] Rank applicants within the appropriate vacancy and criteria version.
  - [x] Provide a CAR-style results view/export based on the supplied sample.
  - [x] Handle background investigation, appointment, probation, and district fields separately from scoring where applicable.

Phase 5 is complete locally. HR designates an active Division Office Assessor as the lead for each posting. Each application has one assigned assessor who scores all criteria; a different designated lead finalizes qualification. The CAR view and CSV export use the criteria profile attached to each application. A rejected position-specific document moves an active application into correction, and resubmission attaches the replacement version. Official scoring rubrics still need confirmation before real assessments. Production migrations have not been deployed.

## Phase 6 — Verification and completion

- [x] Test a new applicant applying for teaching only.
- [x] Test a new applicant applying for non-teaching without a school.
- [x] Test one applicant applying to both tracks.
- [x] Verify document reuse, permissions, status synchronization, and notifications.
- [x] Verify assigned assessors can score only authorized applications and only authorized approving users can finalize results.
- [x] Verify school staff, unassigned assessors, and document reviewers cannot access non-teaching scoring through an unrelated role.
- [x] Verify Super Admin can create multiple Division Office Assessor accounts and manage each independently.
- [x] Verify assessor login routing, vacancy assignments, role removal, and account deactivation enforce the intended access.
- [x] Verify scoring limits, totals, rankings, and criteria-version preservation.
- [x] Run regression checks for the existing teaching workflow.
- [x] Document deployment requirements and any remaining limitations.

Phase 6 local verification is recorded in [non-teaching-phase-6-verification.md](non-teaching-phase-6-verification.md). The new account and routing tests found and fixed missing Division Office Assessor recognition in the Auth trigger and a paused-assessor redirect loop.

## Current status

Phases 1–6 are complete locally. Production deployment, approved scoring rubrics, and the documented operational decisions remain outstanding.
