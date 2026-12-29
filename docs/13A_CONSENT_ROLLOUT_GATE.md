# 13A — closed-by-default child enrollment

The app currently shows a **placeholder** parental consent policy. It is not a
legal approval and should never be accepted for actual child enrollment. This
draft migration adds a database rollout policy (closed by default); only the
disposable local/CI sample seed enables placeholder test consent. A future
approved rollout must separately replace the version/copy, verify guardian
authorization and set the exact approved non-placeholder version.

- Service-only consent recording, even a direct service-role INSERT, refuses
  to grant consent while the policy is closed. Existing active consent records
  cannot unlock fresh child creation or learning when the policy is closed.
- Current consent evaluation confirms the narrow DB rollout RPC; a failed
  lookup fails closed. Child access and consent recording additionally refuse
  a placeholder version against a non-loopback Supabase endpoint.
- Parent consent status distinguishes stored history from permission to enroll.
  The page shows an enrollment-paused state. Family history, withdrawal and
  erasure remain available. Child Mode entry now requires exact request origin.
- Hosted configuration remains untouched. The seed is for a disposable local
  stack only; do not run it on a hosted project.

Tests simulate closing the policy in the disposable test DB, verify that
recording, creating/updating child profiles and starting lessons fail, confirm
history and withdrawal/erasure still work, and restore the local seed gate.
Route tests cover a non-loopback placeholder configuration. No real enrollment,
hosted database action, real AI call, deployment or legal-compliance claim.

## Next architectural blocker: separate child credentials

The current active-child cookie is not an independent security identity; a
parent JWT is still shared by the browser. Before any actual learner pilot:

1. Introduce a short-lived, scoped, opaque learner session with hashed storage;
   grant no direct parent PostgREST/table permissions to the learner.
2. Atomically deactivate/rotate the parent browser session on child entry,
   ensure stale parent tabs and copied refresh cookies cannot bypass the gate,
   and keep parent reauthentication separate from the learner credential.
3. Bind every child endpoint to one server-owned child/run and current consent,
   not caller-selected IDs. Provide server-projected read-only curriculum and
   verified mutations only; do not expose privileged service credentials.
4. Exit Child Mode through fresh parent authentication, rotate/revoke the
   learner token, and restore only a freshly verified parent session. Test
   cross-family access, logout, replay, expiration, revocation and erasure
   across multiple tabs and devices in isolated staging.

This design needs its own reviewed implementation and migration before a real
pilot. The rollout gate intentionally keeps learner enrollment off meanwhile.
