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

## Reviewed video availability boundary
The learner now reads only current approved rank-one/rank-two resources with
their matching approved candidate identity, rank and safety fields. A retired,
rejected, stale, missing or mismatched candidate/resource cannot be resurrected
by the older stored fallback ID. If only the backup is approved it remains
the backup; if neither is approved the learner sees the existing safe
video-unavailable state (including disposable legacy samples without vetted
candidate links). Development-only preview fixtures are unchanged.

Discovery and revalidation apply the same duration, caption, public-visibility,
Made for Kids, embedding and region checks. The explicit current pilot review
region is Nigeria (NG): an allowed list must include NG and a blocked list
must not include NG; malformed metadata fails closed. Google omits the optional
regionRestriction field when no region list is specified. This does not prove
worldwide playback or human content quality; international target countries,
actual rights/caption/playback review, child-directed API-client designation,
and current revalidation operations remain release gates. No provider or
hosted integration has been activated by this code checkpoint. See the
[YouTube video metadata reference](https://developers.google.com/youtube/data/reference/rest/v3/videos)
and [child-directed embed guidance](https://support.google.com/youtube/answer/171780).

## Optional video, explicit load
Entering a lesson's optional video step (including a resumed lesson) stays
first-party. No external script, player, or remote thumbnail is requested
until the learner chooses Watch Video or Watch Backup Video. This is an
honest playback choice, not a substitute for legally reviewed guardian
consent or the YouTube child-directed app designation. A failed primary
offers the approved backup without loading it until chosen. A failed backup
remains unavailable. Continue to Key Idea works with or without a video;
assessment, rewards and eligibility are unchanged. The embedded player
retains controls, keyboard access, captions availability and no autoplay.
Preview and disposable browser regressions use local synthetic interception,
never actual YouTube traffic.
