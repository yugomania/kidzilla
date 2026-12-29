# 14B — educator-reviewed offline Owl Tutor answer bank

Gemma 4 E2B was the best of two local model candidates, but still missed five
of 24 deadlines and had incorrect/incomplete pedagogy. Do not enable live
generation. Instead, draft answers with a local model outside the learner app,
screen them, and have an educator review each exact answer revision against
the published source. The bank has no provider invocation or child input.

- `/admin/tutor-bank` lists only non-sample published lessons and exact source
  excerpts for both presets. An admin can paste/write a draft, review it and
  approve the exact revision with password, educator attestation and reason.
  Automated moderation is a screening layer, not proof of correctness.
  An approved answer is immutable; revoke explicitly before editing. Each save
  appends a revision. Stale/concurrent transitions fail, past review and
  revocation reasons persist. No direct browser or service-role table writes.
- `20261228000009_reviewed_tutor_bank.sql` is additive and applies only in
  approved disposable CI. Service-only RPC verifies admin role, immutable
  published non-sample lesson version and optimistic revision under a lesson
  lock. Draft, revoked, stale and unsafe replies fail closed.
- With **TUTOR_REVIEWED_BANK_ENABLED=true** (default OFF), the existing
  eligible-child lesson explanation endpoint retrieves only the freshest
  approved exact version and grounding fingerprint, re-runs output moderation,
  returns no provider-generated output and never falls through to a model.
  Missing or revoked answers return a safe unavailability message; the learner
  can read the lesson explanation. Existing consent, enrollment, restricted
  learner scope, daily limit and active-stage guards remain in force. This
  flag must not be enabled in hosted environments until staging is approved.
- Private curriculum assessment keys must stay outside Git and model prompts.
  Local drafting inputs should contain only the exact student-facing lesson
  explanation/objectives. Do not label generated answers as educator-approved.
  Since source fingerprints include the actual lesson ID, staging imports
  need an explicit exact-source match and review; no automatic publishing.

No provider calls, production activation, deployment or hosted migration are
part of the code checkpoint. Real private curriculum and video review remain
separate; no claim of human tutor-response review.

The admin page can also load the private Owl draft pack locally. It matches
one stable lesson key, full student-facing source SHA-256, and preset to the
current published lesson. A mismatched, duplicated or non-draft pack is
refused. File loading only fills the editor; save and educator approval remain
separate explicit actions. The file and its other lessons never leave the
browser. The private drafting artifact itself is not committed.

See [14C offline learner boundary](14C_OFFLINE_LEARNER_BOUNDARY.md) for the
subsequent hardening that makes the reviewed bank the only production learner
answer path. All externally hosted setup and per-revision approvals remain
separate from testing.
