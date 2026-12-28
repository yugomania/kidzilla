# 11K.1 — persisted parental consent and withdrawal

**Authorized isolated migration candidate only.** On 28 December 2026 the owner approved writing and testing migration scripts on disposable Supabase CI databases. No hosted database, deployment or production data changes are authorized.

- Migration `20261228000001_consent_lifecycle.sql` adds nullable revocation/supersession timestamps without deleting historical consent. Its legacy-duplicate backfill marks earlier active versions superseded, not withdrawn; a partial unique index prevents duplicate active records for one parent/version.
- The service-only consent record/withdraw RPCs serialize on the parent row, choose the version server-side and timestamp in Postgres. Direct authenticated/anonymous consent mutations are denied. App handlers verify parent session, exact origin, explicit agreement/withdrawal and fresh password before calling the service RPC. Sequential and concurrent retries are safe.
- Learner profile changes and fresh lesson run/attempt/event/tutor/reward/mastery/projection writes check current consent and the same parent row lock. Existing owned history remains readable to the parent, account/child erasure and retention handling are not blocked by withdrawal. Application Child Mode still shares the parent JWT; this is not a separate restricted learner identity. Legal review, deployment configuration and final consent copy remain pending.
- Revoke all still-active version records; renewal creates a new record, preserving revoked history. An already-open Child Mode tab is denied future child API activity; server-side mutation guards also protect the race between API authorization and commit. Already transmitted content/requests cannot be retroactively revoked.
- Parent-only settings such as timezone can be changed after withdrawal, but no learning settings or derived rebuild may run without current consent.
- Fresh isolated CI applies all migrations and checks direct-client denial, obsolete consent, serialized grants/withdrawals, current version, protected learner writes, history retention, renewal and erasure. Actual browser journey exercises withdrawal and re-grant using synthetic accounts, not real children.

## Upgrade and rollback review before hosted application

1. Back up the approved staging/production database. Inspect row counts, legacy duplicate groups and existing policy/version history without exporting identifying data. Confirm the legal consent version and planned migration window.
2. In a disposable staging clone, record before/after counts. Backfill should preserve total consent records and produce one live row per parent/version. Test old rows, withdrawn records, concurrent renewal, rejected authenticated writes and cascading erasure.
3. Deploy matching app and schema together; the new app expects `revoked_at`, `superseded_at` and the service-only RPC. Do not run old direct-consent-write application against the new schema.
4. Roll back only from the reviewed snapshot or a reviewed forward fix; never drop historical revocation fields in a live database or restore direct client mutation privileges merely to make an old app work. Keep sign-in and parent erasure available and child learning fail-closed during incidents.

This candidate has no hosted rollout, no live AI, no assertion of legal compliance.
