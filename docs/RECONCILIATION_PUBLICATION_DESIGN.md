# Pre-launch schema decisions — review proposal, not an applied migration

## A. Durable reward and parent analytics reconciliation

The verified lesson transaction already writes a completed run, one completion event, and authoritative score. In-page retries are idempotent. A tab can close before both derived stores have synchronized. 11J.3 adds bounded complete reads and fail-closed projection handling but intentionally does not claim atomic multi-query reads or writes.

Proposed next migration (not created/applied in this candidate):

- Add nullable `rewards_synced_at`, `projections_synced_at` and retry metadata to completed lesson runs. Existing runs initially remain eligible for reconciliation; do not falsely backfill timestamps. Keep reward/attempt IDs, event keys and authoritative scoring unchanged.
- Use a service-role-only claim/finalize RPC with a short lease and deterministic bounded batch ordered by completion time and ID. Per-learner serialization is required; never let an older snapshot overwrite newer aggregates. Persist only operational status, no passwords, answer contents or sensitive child data.
- Mark success only after the relevant canonical reward rows or projection transaction completes. Preserve independent statuses so one successful phase is not repeated unnecessarily; idempotent retries may safely recompute it after an interrupted finalization. Backoff with a capped delay, log aggregate failure counts, and leave exhausted items visible for authorized intervention.
- Implement a transaction-scoped projection replacement RPC or version-checked write so updates and stale cleanup from one complete input snapshot commit together. Never delete existing history based on a failed/truncated query or a stale source version.
- Cron endpoint requires existing strict `CRON_SECRET` and service-role configuration; no request-supplied child or run selector for public callers. Owned-child in-page retry remains available, including once the daily time limit is reached, without opening a new lesson.
- Verify in isolated local Supabase CI: simultaneous workers claim once, crash after reward write before marker, missing publication/consent, deleted family, repeated runs, exact scores, projection failure, stale lease recovery, retry after daily limit, bounded batches, and unauthorized RPC/cron calls. Never run the migration against hosted or production data without explicit owner approval and rollback review.

## B. Curriculum publication lifecycle

The current hierarchy and resource/question approval fields are not a lesson publication boundary. Creating a lesson in the existing tables can immediately expose an unfinished lesson or change the prerequisite sequence for children. Therefore no unrestricted CRUD/import endpoint should write drafts into the live curriculum.

Proposed design:

1. Separate admin-only draft namespace or versioned records with explicit draft, review, published, and retired states. Drafts remain invisible to child data access and normal curriculum progression. No live learner identifier or answer keys returned to child clients.
2. Validate an immutable draft snapshot: level and subject support, order/prerequisites (no cycles), objectives, original explanatory text, approved distinct primary and backup video, child-safe media and accessibility review, practice and assessment coverage, answer-key validation for all four question formats. Never treat sample placeholders as publishable.
3. Require authenticated administrator plus fresh password reauthentication for publish/retire. A single transactional publishing RPC rechecks the exact reviewed version, publishes one immutable version atomically, and logs admin ID, timestamp and audit reason. No authenticated direct writes to status fields or historical question keys.
4. Tie lesson runs and attempts to an immutable published version. Changing text, questions, scoring or prerequisites creates a new version rather than editing items already used in a verified run. Existing in-progress runs continue their original version; retirement does not cascade-delete learner history.
5. Decide how pilot samples are migrated: keep existing isolated CI fixtures readable only for test/dev; reject unreviewed sample/placeholder content in staging/production launch acceptance. Backfill compatibility requires review against actual existing constraints and data; no migration run on hosted systems.
6. Add admin draft editor, review diff and explicit validation checklist; export/import a portable, non-executing content package first. Validate structure server-side and never publish automatically when importing or saving a draft.
7. Tests: non-admin/Child Mode denial, draft invisible through server and direct RLS, transactional failure leaves old content, conflicting edits/versions, no deletion or score changes for historic runs, missing/rejected media, eligibility across publication/retirement, cannot bypass review via direct API.

The implementation is separable into draft data, review tooling and isolated CI migrations. Owner approval is required before schema work or hosted rollout; RAG and live AI remain deferred. Human educator and video review is mandatory before publishing the pilot.
