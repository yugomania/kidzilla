# 12A — Published-curriculum RAG baseline

## What works

The Owl Tutor can retrieve a small, deterministic selection of reviewed
student-facing lesson excerpts before generating a preset hint. This is a
lexical retrieval baseline (not a vector database or a trained model).

- Server-side Child Mode authorization and current lesson/topic checks happen
  before retrieval.
- The retrieval query uses the current published, non-sample lesson title,
  approved learning objectives and one of two fixed presets. It reads only
  the published lesson's short explanation and objectives.
- Excerpts are normalized, bounded, screened, ranked by lexical overlap and
  example relevance, and limited to three passages. The content/version
  fingerprint namespaces the tutor cache to prevent stale content reuse.
- The provider payload contains only sanitized approved educational excerpts
  and the fixed preset. No assessment questions, answer keys, draft material,
  child-entered free text, child identifiers, or retrieval fingerprint are sent.
- Missing, retired, unpublished, sample, mismatched, or unsafe content fails
  closed. Offline deterministic responses use approved excerpts.
- `TUTOR_RAG_ENABLED=true` enables retrieval; leave it unset by default. In
  production a child-facing tutor also requires this flag, the existing tutor
  enablement flag, and the existing approved-provider safeguards.

## Verification and boundaries

Unit tests cover ranking, example selection, source isolation, sanitization,
cache versioning, and API rejection before provider access. The disposable
database test exercises a synthetic published lesson and verifies no retrieval
from draft/retired content and no quiz data in the provider payload. No hosted
database, provider API, real child data, paid service or model training is used.

This baseline does not establish actual LLM factuality, prompt-injection
resistance, educational quality, or regulatory compliance. A human must review
the curriculum and media before publication; no assessment answer keys should
be embedded or indexed. Production AI must remain disabled until the provider,
privacy controls, safety evaluations, and cost limits are approved.

## Next phases

1. Educators review original lesson drafts and complete the required practice
   and assignment question coverage.
2. Prepare a separate, licensed, approved student-facing supplementary corpus,
   with source provenance and versioned retirement. Evaluate retrieval quality
   against the lexical baseline; add embeddings/vector search only if useful.
3. Select a provider and run controlled adult-only factuality, age-appropriate
   pedagogy, refusal, prompt-injection, privacy and cost evaluations. Establish
   explicit approval before sending data to an external provider.
4. Consider fine-tuning on reviewed, de-identified or synthetic teaching
   examples only if evaluation demonstrates a meaningful gap. No training
   has been performed and no student data is authorized for training.
