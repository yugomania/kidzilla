# 13B — server-scoped child navigation and fail-closed learning reads

The Child Home and Subject rooms no longer instantiate a Supabase browser
client or send a parent JWT directly to the database for their learner data.
They use a read-only, no-store server navigation endpoint with one fixed view
selection: home, mathematics or English.

- The endpoint derives the active learner from the existing server guard and
  verifies both ownership and current approved consent. No child, grade or
  working-level override is accepted from the request.
- It returns a minimal display profile, requested room summaries, only
  completed IDs belonging to visible lessons, aggregate rewards and daily
  limit status. Parent/child identifiers, raw events/ledgers, and assessment
  answer keys are excluded. The legacy active-child read no longer returns
  parent identity or profile timestamps.
- Curriculum and daily learning history use exact counted, deterministic
  pagination; a working-level query error does not fall back to a potentially
  wrong school grade. Missing, partial or failed progress/time readings return
  a retryable failure, not a reset allowance or fake empty room. The daily
  time test covers more than 1,000 events.
- The new browser smoke confirms both real child pages use only the server
  navigation projection, verifies scope and rejects a submitted child ID.
  Existing child lesson, assessment, rewards and parent gate flows remain.

This is a **prerequisite**, not the final separate learner identity. The
browser still holds the present shared parent auth session and existing
Child Mode cookie. The next architectural phase must use restricted learner
credentials, revoke/rotate the parent session and prove that direct PostgREST
access with stale parent JWTs cannot bypass the lock. The closed-by-default
13A consent rollout gate remains essential. No hosted database, deployment,
real learner data, or AI activation.
