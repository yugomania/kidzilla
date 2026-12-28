# Kidzilla — Review and pre-launch checklist

**Status:** Development review candidates only. No branch merged, no deployment, and no hosted database changes. The approved 11F checkpoint is preserved. This document describes verified development evidence and unresolved launch gates, not a production-readiness claim.

## Current candidate status (13E verified; 14A review candidate)

- [13E restricted Child Mode](https://github.com/yugomania/kidzilla/pull/24) passed [CI #82](https://github.com/yugomania/kidzilla/actions/runs/52388697922): 361 tests including 25 database tests, two authenticated browser journeys, production and responsive checks, and 48 offline RAG evaluations. Separate opaque learner credentials, copied parent access/refresh denial, password exit, closed enrollment safety and scoped learner navigation are verified in disposable CI. Hosted flags remain closed.
- The previous [curriculum publication](https://github.com/yugomania/kidzilla/pull/15), [offline RAG](https://github.com/yugomania/kidzilla/pull/16), [retrieval comparison](https://github.com/yugomania/kidzilla/pull/17), [private educator import](https://github.com/yugomania/kidzilla/pull/18) and [provider budget safeguards](https://github.com/yugomania/kidzilla/pull/19) checkpoints remain integrated. The private 30-lesson/300-question pack is not in Git; exact approval and video review records must be preserved privately and tied to each published revision.
- [14A staging and adult evaluation](14A_STAGING_AND_ADULT_EVALUATION.md) prepares synthetic-only staging checks and a manual evaluation packet. It does not grant permission to provision hosted staging, apply migrations, publish lessons, call models or train a model.
- **Before real child enrollment:** complete consent/guardian verification and privacy review, reviewed media and exact curriculum revision publication, hosted synthetic staging and real adult-only model evaluation, plus provider-level billing/data-processing controls. No production enrollment or AI activation yet.

## Review in a separate checkout

Use Node.js 22 and a new folder rather than overwriting the existing local Kidzilla workspaces or backups:

```powershell
git clone --branch feat/13e-restricted-child-mode-integration --single-branch https://github.com/yugomania/kidzilla.git kidzilla-review
cd kidzilla-review
npm ci
npm run dev -- --port 3002
```

The development previews need no Supabase or live AI:

- Preview index: http://localhost:3002/preview
- Child dashboard and rooms: http://localhost:3002/preview/child-home and http://localhost:3002/preview/subject
- Lesson and assessments: http://localhost:3002/preview/lesson and http://localhost:3002/preview/assessment
- Sticker Book: http://localhost:3002/preview/rewards
- Parent and family: http://localhost:3002/preview/parent-dashboard and http://localhost:3002/preview/family
- Curriculum readiness: http://localhost:3002/preview/curriculum

Inspect the visuals and use keyboard Tab/Shift+Tab/Escape. Select a learner or preview state to exercise loading, retry, progress, earned/locked stickers, and the synthetic parent gate. Previews must return HTTP 404 in production; do not grant real consent, create real child records or run live discovery from a preview.

## Verification gates

| Gate | Evidence or remaining work |
| --- | --- |
| 11F lesson experience | Draft PR #3, CI #52: 147 tests passed, including 18 live PostgreSQL tests. |
| 11G rewards | Draft PR #4, CI #53: 154 tests passed, including active-child rewards endpoint ownership/consent checks. |
| 11H curriculum readiness | Draft PR #5, CI #54: 164 tests passed, including live admin role/Child Mode protections. Readiness checklist is not a publication gate. |
| Framework security | Draft PR #6, CI #55: 164 tests/build passed; browser dependency installation failed due to unlocked npm re-resolution. The later locked test-runner change must receive fresh CI. |
| 11I accessible experience | Draft PR #7, CI #56: 166 tests passed (18 live DB), zero npm advisories, production and preview browser checks passed. Owner visual acceptance still required. |

## 11J — Complete backend integration (isolated browser candidate and remaining staging gates)

11J.1 [CI #58](https://github.com/yugomania/kidzilla/actions/runs/52349107834) passed 170 tests (18 live database), build, browser checks and the actual authenticated local Supabase family/lesson/rewards/admin journey. External media was blocked intentionally. 11J.2 [CI #60](https://github.com/yugomania/kidzilla/actions/runs/52355100408) passed 181 tests (18 live DB) and authenticated password denial/unlock, build and responsive previews. 11J.3 [CI #61](https://github.com/yugomania/kidzilla/actions/runs/52356597099) passed 214 tests (19 live DB), including complete 1,234-row reward and parent-report totals. 11J.4 [CI #62](https://github.com/yugomania/kidzilla/actions/runs/52358028670) passed 245 tests, including 31 content-bank checks. 11J.5 requires fresh CI. Hosted staging remains a separate step. Use an isolated staging or CI environment with synthetic test families only. Obtain approved environment access without copying secrets into chat, screenshots, commits or logs. Do not point the existing RLS tests at hosted/production Supabase.

1. Verify the real authentication loop: parent registration, email verification, login, password reset, current-version consent, create/edit/select child, and secure Child Mode exit.
2. Verify live server routes and data isolation: parent and admin role restrictions, cross-family access denial, current consent enforcement, daily time limits, verified lesson runs and answer submission idempotency.
3. Run an authenticated browser walkthrough against the approved development database: one learner selects a subject and completes a lesson; scoring is server-authoritative, the Sticker Book reflects canonical totals, replays/retries do not add duplicate rewards, and the parent report reflects verified progress.
4. Verify failure recovery, including stale tabs and partial reward/projection synchronization. Keep the existing in-page retry until separately reviewed durable reconciliation is implemented.
5. Verify admin workflows with synthetic approved/rejected questions and video candidates; confirm manually reviewed video and backup playback. No unreviewed or sample content should be treated as launch-ready.
6. Capture repeatable tests, not just screenshots, and independently verify the exact candidate SHA in GitHub CI.

## Historical launch blockers (11J snapshot; see current candidate status above)

- **Parent Gate authorization:** 11J.2 replaces arithmetic with the current parent’s password verified through an ephemeral Supabase Auth session, also required for the permanent-delete application endpoint. Failed, unavailable or rate-limited verification preserves Child Mode / learner data. Verify this candidate in isolated CI and confirm hosted Auth rate limits before rollout. The active-child cookie and shared parent JWT are still an application-level boundary, not a separate restricted learner identity; direct database authorization, durable per-account attempt controls, password-manager/device policy, and fresh authentication for other sensitive operations remain launch gates.
- **Consent and data protections:** 11J.5 requires verified parent password for application-level consent recording/renewal, but database-level current-consent enforcement, durable revocation/uniqueness and account deletion remain separate decisions; complete privacy/child-safety/legal review for the pilot.
- **Curriculum publication:** add a draft/published lifecycle and safe authoring workflow before unrestricted curriculum CRUD or deletion; never allow unfinished lessons or changed historical answer keys to appear silently to children.
- **Content quality:** 30 original lessons with objectives, 180 questions and media-selection briefs are drafted in `content/pilot-drafts/`; educator curriculum mapping, approved distinct primary and backup videos and genuine playback remain pending; eliminate seeded placeholders. The new readiness report finds gaps but does not certify content or live playback.
- **Durable reward and analytics recovery:** 11J.3 rejects incomplete reads and preserves saved progress, but still needs separately approved persistent markers, serialization/transaction boundaries and a scheduled reconciliation worker for closed-tab partial sync.
- **Hosted configuration:** configure minimum 15-character passwords and breached-password checking; review credentials, middleware, RLS and environment values; verify production dependency audit and staging end-to-end results before any deployment.
- **RAG and AI tutor:** remain deferred to the previously agreed curriculum-grounded AI phase. Do not enable free text, paid external providers or live retrieval until curriculum review, data-minimization and safety evaluation have been approved.

When these are dealt with, review the latest draft PR's complete diff and CI on its exact head. Do not merge multiple stacked review branches independently.
