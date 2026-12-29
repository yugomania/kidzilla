# 14C — offline learner boundary

The learner-facing Owl Tutor accepts only the two existing preset modes. The
approved-answer bank is now the sole production path. When the bank is off,
unavailable, missing a revision, or stale, the learner receives the existing
safe unavailability message. The old live provider, billing, evaluation, and
RAG flags cannot enable live inference on the child route. Development and
test keep the deterministic stub only, with explicit provider override and
a transport that refuses network access. The adult-only synthetic evaluation
and authoring tools remain separate.

Google's Gemini Developer API terms exclude applications directed to or likely
to be accessed by under-18s; this is not a free-tier-only restriction.
The provider catalog no longer marks Gemini child traffic allowed. See
[Gemini API Terms](https://ai.google.dev/gemini-api/terms). The locally downloaded
Gemma model used for offline drafting is a separate workflow. No model was
trained, no child data was used, and no model is invoked by the learner API.

## Exact private handoff
- Owner-reported review is recorded outside the repository against the exact
  delivered answer pack and tracker hashes; it does not authenticate an
  educator, set database review fields, or approve any unseen changes.
- Keep the import format and each row's pending status intact. Import against
  the published lesson key and full student-facing source SHA-256, then save
  each matching draft. An authorized administrator reviews and attests the
  exact revision with password and reason before activating it.
- An edited lesson or answer requires a new review. Missing, mismatched,
  revoked or unapproved revisions cannot be served.
- Videos, consent/legal design, hosted staging identity/credentials, migration
  and launch approval remain separate. Do not publish or activate real child
  enrollment based on the draft review report. No hosted changes are part of
  this code checkpoint.
