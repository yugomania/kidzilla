# 13D — direct old-parent-JWT database lock proof (disabled by default)

The 13C foundation provides a durable Auth session lock marker separate from
the learner credential. This additional migration tests the database-side
lockdown before the browser transition is integrated.

- Restrictive RLS (ANDed with existing permissive policies) covers every
  currently RLS-enabled public table for the authenticated role when the
  explicit strict mode is enabled. A missing signed Auth session claim or
  missing policy row fails closed in strict mode.
- Security-definer admin and historical-lesson predicates also check the
  session lock. Other security-definer write RPCs remain service-role-only.
- The default is **off** so the existing browser continues to work; never
  activate this flag before integrating the service-only learner resolver,
  scoped child APIs, Auth session rotation and password-gated parent exit.
  The 13A consent rollout guard remains closed for hosted enrollment.
- Disposable tests issue a synthetic learner credential, enable the policy,
  use the original signed parent/admin JWT for direct table reads, mutation
  and admin calls, and verify no rows/permission are available. A fresh
  password-authenticated session and unrelated parent remain functional.
  Service-scoped learner resolution remains possible; revocation of the
  learner credential does not unlock the old JWT. Tests restore the flag.

## Remaining implementation

This policy proof is not a complete sandbox. A parent JWT can still be a
credential for the Supabase Auth API until its refresh session is revoked;
public anonymous data follows its separate policies. New tables and
security-definer RPCs require explicit review. Before pilot, integrate the
opaque session cookie and actual server transition, remove/revoke parent
browser credentials, preserve the old JWT lock until the verified Auth
token lifetime has elapsed, and run a real browser replay/refresh and
multi-tab test. Never turn this on against a hosted database as an experiment.

No hosted migration, real child data, real AI activation, merge or deployment.
