# 12C — private educator draft pack loader

The admin Draft & Publish page now accepts the original unpublished educator
review JSON format. This is an authoring convenience, not a bulk publisher.

1. On a signed-in authorized admin's **new empty draft**, choose a local draft
   pack JSON file (maximum 512 KB, up to 60 lessons).
2. Select a lesson and click **Load Lesson Into New Draft**. Reading the file
   and choosing a lesson make no network requests, do not use browser storage,
   and leave the database untouched. The selected lesson is projected into the
   existing editor; the other lessons are cleared from component state.
3. Choose a real matching grade/subject topic, check lesson order and
   prerequisites, and explicitly save the single draft. The page refuses
   automatically loading a content key already present in the draft list.
   Existing versions use the separate explicit version workflow.
4. Review the exact saved revision. Imported files cannot assert educator
   approval, media safety, review state or a publication decision. The loader
   strips metadata and video fields; select distinct, genuinely reviewed
   media and explicitly approve/publish through the existing password-gated
   server controls. No lesson is automatically approved or published.

The private 300-question educator pack is separate from source control and
contains assessment keys. Do not commit, publicly share, index it for RAG,
or deploy it. The local structural checks found five practice and five
assignment questions with coverage for every objective in all 30 drafts.
The existing publication validator still flags missing media for each lesson;
human curriculum alignment and pedagogical review are mandatory.

Tests cover malformed files, overly large packs, duplicate keys/orders/prompts,
non-draft, reviewed or media-approved state, unsupported scopes, and whitelisted
conversion. The synthetic real browser smoke loads a local fixture, checks zero
POST before explicit Save Draft Revision, verifies topic filtering and the
review blocker, then saves to the disposable local database only. No live content
or hosted database changes.
