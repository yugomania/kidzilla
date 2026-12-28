# 13E — restricted Child Mode transition (isolated feature candidate)

The separate learner credential is wired into the app behind
`LEARNER_SESSION_V2_ENABLED=true` **and** the matching explicit database
restrictive-lock flag. Both are OFF by default. A mismatch or missing policy
returns a safe unavailable/pause state instead of using an ambiguous identity.
This is a disposable CI candidate only; no hosted activation is permitted.

## Flow and boundaries

1. A verified parent selects an owned learner while current consent is valid.
   The server obtains the exact signed Auth session ID, verifies the token with
   Auth and issues the 256-bit learner credential through the service-only
   transaction. It locks the old Auth session before revoking its refresh
   session and clearing parent Auth cookies. The browser receives only the
   short-lived, strict-same-site, HTTP-only opaque learner cookie.
2. All child APIs resolve that credential through the service-only vault and
   use the server-derived parent/child scope. No browser Supabase client is
   used for child navigation. Middleware allows child pages/API and the
   password-gated exit without requiring parent Auth, while denying parent/admin
   pages and APIs. Server parent authorization also checks the signed Auth
   session lock even without a child cookie. The old shared UUID cookie is
   refused in restricted mode.
3. Expiry/invalid token denies learner access. Withdrawal or a closed rollout
   pauses learning but preserves a limited exit-only identity tied to an
   unexpired credential.
4. Exit requires a fresh parent password. New Auth cookies are staged in
   memory until the one-time learner-exit consume succeeds, then committed.
   Wrong password, rate limit, an unavailable service or failed consume cannot
   publish new parent cookies. The old Auth session lock is never released.
5. The real local browser harness runs once in legacy mode and independently
   in restricted mode; the latter toggles only the runner-local DB flag and
   restores it. It verifies opaque cookie, parent cookie removal, direct replay
   of the original signed access token, rejection of the original refresh
   credential, correct password exit and fresh parent Auth cookie, plus the
   existing consent, lesson, answer, rewards, reporting and admin journeys.
   All accounts and tokens are synthetic, never printed.

## Limits

No real learner, hosted Supabase, real provider, deployment, merge or launch
approval. The restrictive Auth lock, consent policy and model flags must stay
closed in hosted environments until the owner approves a separately reviewed
staging plan. Legal consent/guardian identity, educator curriculum approval,
reviewed media and actual adult-only model evaluation remain mandatory.
Test multi-device session recovery, logout and token lifetime configuration
in approved staging before real enrollment; Auth lock retention cleanup
remains a further operational design decision.

Cookie-removal regression: an isolated local Next.js/Chromium reproduction
confirmed that a route combining cookie-store mutations with a response cookie
using only Max-Age=0 can leave an **empty** HttpOnly session cookie; adding
an explicit past Expires timestamp removes it. The strict browser check
continues to require complete absence, not merely an empty value. The old
access/refresh replay assertions are unchanged.
