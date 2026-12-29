# 13C — independent learner credential foundation (not activated)

This draft adds the service-only primitives for a future independent learner
session. It does **not** change the current Child Mode cookie, parent JWT,
RLS behavior, browser sign-in or exit route. The 13A rollout gate still
prevents actual learner enrollment.

- A server creates a cryptographically random 256-bit opaque token. Only its
  SHA-256 hash is sent to the database; the future HTTP-only, strict-same-site
  cookie contains the opaque token. Canonical token validation refuses aliases
  and malformed input.
- Issuance verifies the actual Supabase Auth session ID belongs to the parent
  and the learner belongs to that parent, locks the parent row, and binds the
  credential to the exact active consent record. Fixed expiry is two hours.
  Concurrent replacement revokes the old learner credential transactionally.
- Resolution and revocation are service-only. Withdrawal, supersession,
  expiry, replacement, erasure and explicit revocation make the old token
  invalid. Renewing consent does not reactivate an old credential.
- The old Auth session lock marker is separate from the learner credential;
  child deletion, token revocation and expiry cannot inadvertently release
  that old parent JWT. A narrow SQL predicate compares the authenticated
  signed session_id claim; the future restrictive RLS activation must rely on
  it. The cleanup function purges expired/revoked credentials without clearing
  Auth session markers. The final retention/cleanup policy for old Auth locks
  needs a verified maximum JWT lifetime and Auth revocation proof.
- No endpoint creates/sets this credential yet. The proof uses generated
  synthetic tokens and disposable local/CI accounts only. No raw tokens,
  actual learner data, real model calls, hosted migrations, or deployment.

## Integration and verification required before real pilot

1. Stage the new cookie and lock transaction from a server-verified current
   Auth user/session. Never accept a caller-selected session ID. App entry
   must stop using the old active-child UUID as authority and roll back/recover
   if cookie/session transition cannot be completed.
2. Add restrictive RLS for all parent/child/account tables based on the signed
   Auth session lock. Audit table/RPC/role grants, including RPCs which might
   bypass restrictive table policies. Old access tokens and refresh sessions
   must not gain parent authority from clearing a browser cookie.
3. Remove the old parent access/refresh cookies and safely revoke its Auth
   refresh session on entry; every child route uses the new opaque credential
   through the service-only resolver and strictly scoped read/write methods.
   No learner request may select another child or hold raw service credentials.
4. Exit via password reauthentication using server-derived parent identity,
   new Auth session and staged response cookies. Revoke the learner credential
   before releasing fresh parent cookies; never unlock the old Auth session
   as a convenience. Make recovery from failed transition explicit.
5. Verify copied/stale parent JWT, refresh, direct PostgREST, cross-family and
   multi-tab cases, credential rotation/expiry, consent withdrawal, erasure
   and legitimate parent/child browser flow against disposable CI and approved
   synthetic staging. Do not open enrollment until this is complete.
