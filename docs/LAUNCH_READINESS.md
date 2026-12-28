# Kidzilla — Review and pre-launch checklist

**Status:** Development review candidates only. No branch merged, no deployment, and no hosted database changes. The approved 11F checkpoint is preserved. This document describes verified development evidence and unresolved launch gates, not a production-readiness claim.

## Review in a separate checkout

Use Node.js 22 and a new folder rather than overwriting the existing local Kidzilla workspaces or backups:

```powershell
git clone --branch feat/11i-accessibility --single-branch https://github.com/yugomania/kidzilla.git kidzilla-review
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

The 11J.1 regression harness is wired into remote CI using an isolated local Supabase and synthetic accounts; verify its fresh run before claiming the authenticated browser flow passed. Hosted staging remains a separate step. Use an isolated staging or CI environment with synthetic test families only. Obtain approved environment access without copying secrets into chat, screenshots, commits or logs. Do not point the existing RLS tests at hosted/production Supabase.

1. Verify the real authentication loop: parent registration, email verification, login, password reset, current-version consent, create/edit/select child, and secure Child Mode exit.
2. Verify live server routes and data isolation: parent and admin role restrictions, cross-family access denial, current consent enforcement, daily time limits, verified lesson runs and answer submission idempotency.
3. Run an authenticated browser walkthrough against the approved development database: one learner selects a subject and completes a lesson; scoring is server-authoritative, the Sticker Book reflects canonical totals, replays/retries do not add duplicate rewards, and the parent report reflects verified progress.
4. Verify failure recovery, including stale tabs and partial reward/projection synchronization. Keep the existing in-page retry until separately reviewed durable reconciliation is implemented.
5. Verify admin workflows with synthetic approved/rejected questions and video candidates; confirm manually reviewed video and backup playback. No unreviewed or sample content should be treated as launch-ready.
6. Capture repeatable tests, not just screenshots, and independently verify the exact candidate SHA in GitHub CI.

## Explicit launch blockers (require separate decisions)

- **Parent Gate authorization:** the arithmetic gate is friction, not strong parental authentication. Implement the reviewed PIN/reauthentication design with server-issued challenges/attempt controls before sensitive parent action exposure.
- **Consent and data protections:** decide database-level current-consent enforcement, durable revocation, and parent account deletion; complete privacy/child-safety/legal review for the pilot.
- **Curriculum publication:** add a draft/published lifecycle and safe authoring workflow before unrestricted curriculum CRUD or deletion; never allow unfinished lessons or changed historical answer keys to appear silently to children.
- **Content quality:** hand-curate and human-review 25–30 pilot lessons with approved primary and backup videos, objectives, practice and assignment coverage; eliminate seeded placeholders. The new readiness report finds gaps but does not certify content or live playback.
- **Durable reward and analytics recovery:** separately reviewed migration and reconciliation worker for closed-tab partial sync.
- **Hosted configuration:** configure minimum 15-character passwords and breached-password checking; review credentials, middleware, RLS and environment values; verify production dependency audit and staging end-to-end results before any deployment.
- **RAG and AI tutor:** remain deferred to the previously agreed curriculum-grounded AI phase. Do not enable free text, paid external providers or live retrieval until curriculum review, data-minimization and safety evaluation have been approved.

When these are dealt with, review the latest draft PR's complete diff and CI on its exact head. Do not merge multiple stacked review branches independently.
