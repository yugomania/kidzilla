import { describe, expect, it } from "vitest";
import { buildCurriculumReadiness, type ReadinessSource } from "./readiness";

const base: ReadinessSource = {
  levels: [{ id: "level", code: "grade_1", name: "Grade 1" }],
  subjects: [{ id: "subject", level_id: "level", code: "mathematics", name: "Mathematics" }],
  strands: [{ id: "strand", subject_id: "subject", title: "Number" }],
  topics: [{ id: "topic", strand_id: "strand", title: "Counting" }],
  lessons: [{ id: "lesson", topic_id: "topic", title: "Count to ten", short_explanation: "Count one by one.", is_sample: false, order_index: 1 }],
  objectives: [{ id: "objective", lesson_id: "lesson", description: "Count ten objects" }],
  questions: Array.from({ length: 10 }, (_, i) => ({
    id: `q-${i}`, lesson_id: "lesson", is_assignment: i > 4, is_sample: false, status: "approved" as const,
  })),
  candidates: [
    { id: "c1", lesson_id: "lesson", youtube_id: "approved-one", status: "approved", made_for_kids: true, has_captions: true, embeddable: true },
    { id: "c2", lesson_id: "lesson", youtube_id: "approved-two", status: "approved", made_for_kids: true, has_captions: true, embeddable: true },
  ],
  resources: [
    { id: "r1", lesson_id: "lesson", primary_youtube_id: "approved-one", fallback_youtube_id: "approved-two", status: "approved", rank: 1, candidate_id: "c1", isPlaceholder: false },
    { id: "r2", lesson_id: "lesson", primary_youtube_id: "approved-two", fallback_youtube_id: null, status: "approved", rank: 2, candidate_id: "c2", isPlaceholder: false },
  ],
};

describe("Pilot curriculum checklist", () => {
  it("reports all criteria complete only for reviewed, non-sample content", () => {
    const r = buildCurriculumReadiness(base, new Date("2026-12-28T10:00:00Z"));
    expect(r.totals).toEqual({ lessons: 1, checklistComplete: 1, needsReview: 0, sampleLessons: 0, draftQuestions: 0, pendingVideoCandidates: 0 });
    expect(r.lessons[0]).toMatchObject({ approvedPractice: 5, approvedAssignment: 5, primaryReviewed: true, backupReviewed: true, issues: [], level: "grade_1", subject: "mathematics" });
  });
  it("never counts placeholders, unreviewed videos or mismatched candidates as approved", () => {
    const r = buildCurriculumReadiness({
      ...base,
      resources: base.resources.map((r, i) => i === 0 ? { ...r, isPlaceholder: true } : r),
      candidates: base.candidates.map((r, i) => i === 1 ? { ...r, lesson_id: "other-lesson" } : r),
    });
    expect(r.lessons[0].issues).toEqual(expect.arrayContaining(["missing_primary", "missing_backup"]));
    expect(r.totals.checklistComplete).toBe(0);
  });
  it("does not count draft, rejected, sample or other-lesson questions", () => {
    const r = buildCurriculumReadiness({ ...base,
      questions: base.questions.map((q, i) =>
        i === 0 ? { ...q, status: "draft" } :
        i === 1 ? { ...q, status: "rejected" } :
        i === 5 ? { ...q, is_sample: true } :
        i === 6 ? { ...q, lesson_id: "other" } : q),
    });
    expect(r.lessons[0]).toMatchObject({ approvedPractice: 3, approvedAssignment: 3, draftQuestions: 1, checklistComplete: false });
    expect(r.lessons[0].issues).toEqual(expect.arrayContaining(["practice_shortfall", "assignment_shortfall"]));
  });
  it("requires a distinct approved rank-two backup matching the stored fallback", () => {
    const r = buildCurriculumReadiness({ ...base, resources: base.resources.map((r, i) =>
      i === 0 ? { ...r, fallback_youtube_id: r.primary_youtube_id } : r) });
    expect(r.lessons[0]).toMatchObject({ primaryReviewed: true, backupReviewed: false, issues: ["missing_backup"] });
  });
  it("shows sample lessons, missing hierarchy and empty objectives honestly", () => {
    const r = buildCurriculumReadiness({ ...base, levels: [], objectives: [],
      lessons: [{ ...base.lessons[0], is_sample: true, short_explanation: " " }] });
    expect(r.lessons[0].issues).toEqual(expect.arrayContaining(["sample", "missing_hierarchy", "missing_explanation", "missing_objectives"]));
    expect(r.totals.sampleLessons).toBe(1);
    expect(buildCurriculumReadiness({ ...base, lessons: [] }).totals.lessons).toBe(0);
  });
});
