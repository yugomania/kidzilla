# Kidzilla pilot draft curriculum (not published)

**30 original lessons · 60 learning objectives · 180 questions** (90 practice and 90 assignment, including all four MVP assessment types).

Proposed for Primary 1–3, five Math and five English lessons per grade. These are original draft teaching materials, not a complete national curriculum or a certified mapping. The official [NERDC revised curriculum index](https://nerdc.gov.ng/content_manager/new_curriculum_home.html) and [approved subject offerings](https://www.nerdc.gov.ng/content_manager/Basic%20and%20Senior%20Secondary%20Education%20Curriculum%20Offerings.pdf) establish the review reference and subject scope; the linked detailed revised grade pages could not be inspected. A qualified educator must verify level, sequencing and scope against the current documents.

| Grade | Mathematics | English |
|---|---|---|
| Primary 1 | Counting from 1 to 10; More, fewer and equal; Adding within 10; Taking away within 10; Number patterns up to 20 | The short a sound; The short i sound; Reading common words; Naming words; Using a and an |
| Primary 2 | Tens and ones; Adding two-digit numbers without regrouping; Subtracting two-digit numbers without regrouping; Comparing length in centimetres; Time to the hour and half-hour | Reading sh and ch; Reading beginning blends; One and more than one; Action words; Putting story events in order |
| Primary 3 | Hundreds, tens and ones; Multiplication with equal groups; Division by equal sharing; Halves and quarters; Adding and subtracting three-digit numbers | The main character; Finding the main idea; Nouns and pronouns; Actions in the present and past; Capital letters and sentence endings |

## Review workflow

1. Use the [draft JSON](primary-1-3-v1.json) as the editable source. Generate a readable educator-only copy, including answer keys:

```powershell
node scripts/export-pilot-review.mjs > Kidzilla-Pilot-Educator-Review.md
```

2. Check every proposed objective, explanation, practice answer and assessment answer independently. Confirm accessibility (read-aloud, visual clarity, local spelling and age suitability). The app grades text case-insensitively; capitalization items use distinguishable textual options instead of case-only distractors.

3. Collect review comments by lesson and question key. Verify the official revised grade curriculum and term sequence manually. Mark review completion outside the pack until a reviewed publication lifecycle exists.

4. For each of the 30 lessons, use its original media-selection brief to select a primary and a different backup video. Verify actual playback and embedding, child safety, captions, no advertisements/unsafe recommendations in the pilot environment, grade fit and permission/licence. Do not treat search results or a candidate flag as human approval.

5. While any media, curriculum alignment or educator review is pending, keep the entire pack unpublished. No real links, video IDs, learners, secrets or answer keys belong in the public/client bundle. The JSON is deliberately outside `src` and `public`. This review draft has answer keys visible to repository readers; final approved assessment keys must be managed as private server-side content, not public source. This exporter is offline and cannot write to Supabase.

## Verification

`npx --no-install vitest run tests/pilot-content.test.ts` checks lesson and objective counts, unique stable keys, sequence, draft-only flags, explicit missing-media status, both objectives represented by practice and assignment, distinct prompts, actual application scoring compatibility for all four question formats, wrong-answer rejection, and independent calculation of plain arithmetic expressions. These checks are structural and grading checks, not educator certification.

See [publication and reconciliation design](../../docs/RECONCILIATION_PUBLICATION_DESIGN.md) for the required transactional publication and immutable historical assessment versioning before live import.
