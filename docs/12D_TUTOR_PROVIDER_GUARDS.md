# 12D — conservative tutor provider admission (draft; no activation)

The live child tutor remains disabled by default. This change prepares the
existing gateway for eventual approved, adult-tested model integration without
calling a provider. All adapter tests use injected fake transport responses.

- Exact provider and model identity must be explicitly approved. Separate
  billing and completed adult model-evaluation opt-ins, a positive daily cap,
  a reviewed positive per-request maximum, and a functioning limit store are
  mandatory for a production grounded request.
- Count daily and per-minute activity exactly; read the full cost ledger or
  fail closed. A missing/invalid count, incomplete spend response, zero paid
  budget, or missing approval cannot silently grant provider access.
- The additive service-role-only migration serializes a conservative spend
  reservation and per-child rate/daily admission across server processes
  immediately before a fresh production RAG provider call. The DB checks
  present parental consent, the published non-sample lesson, and an active
  explanation-stage run. A cache hit does not reserve provider spend; prior
  cache and rate guard checks still apply. A missing migration or refused
  admission returns reviewed-source fallback, never an outbound request.
- Reservations are not refunded even after a failed or timed-out call. The
  daily provider aggregate contains no child identifier; the one bounded
  child admission record cascades on child deletion. Existing reported spend
  is counted on top of reservations (intentionally conservative).
- Adapter transport refuses redirects and bounds both headers and body by a
  single deadline and 256 KB response limit; error bodies are not consumed.
  Invalid/unsafe generated replies fall back to selected reviewed excerpts.
- Offline fake transports test OpenAI, Gemini and Hugging Face format paths,
  payload isolation, exact approval, spend/telemetry failure, malformed
  ledger, unsafe response, oversized response and body timeout. The disposable
  database test races synthetic families under a one-reservation budget and
  verifies authorization, rate limit, consent withdrawal and deletion.

## Remaining real-model gate

The reservation is an **estimated application budget**, not a guaranteed
vendor bill ceiling. Before enabling AI for children, obtain provider-level
billing limits, review the exact model and maximum token pricing, account for
all other generation/scoring tasks, verify adult-only evaluation and
privacy/data processing terms, and approve the hosted configuration.
Consent can change after a request has already been sent, so no claim of
revoking in-flight third-party processing is made.

The existing production feature flags must remain blank/off; no real child
data, model calls, model training, external embedding, or paid services have
been authorized here. The migration is prepared for isolated CI only, not
hosted Supabase. No deployment, scheduler or merge is included.
