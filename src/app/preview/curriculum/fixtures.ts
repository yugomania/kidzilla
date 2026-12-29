import { buildCurriculumReadiness, type ReadinessSource } from "@/modules/curriculum";

const source: ReadinessSource = {
  levels: [{ id: "g1", code: "grade_1", name: "Grade 1" }, { id: "g2", code: "grade_2", name: "Grade 2" }, { id: "g3", code: "grade_3", name: "Grade 3" }],
  subjects: [{ id: "math", level_id: "g1", code: "mathematics", name: "Mathematics" }, { id: "english", level_id: "g2", code: "english", name: "English" }, { id: "math3", level_id: "g3", code: "mathematics", name: "Mathematics" }],
  strands: [{ id: "numbers", subject_id: "math", title: "Number" }, { id: "reading", subject_id: "english", title: "Reading" }, { id: "place", subject_id: "math3", title: "Number" }],
  topics: [{ id: "count", strand_id: "numbers", title: "Counting" }, { id: "words", strand_id: "reading", title: "Sight words" }, { id: "tens", strand_id: "place", title: "Place value" }],
  lessons: [
    { id: "l1", topic_id: "count", title: "Counting Objects to Ten", short_explanation: "Count each object once and say the final number.", is_sample: false, order_index: 1 },
    { id: "l2", topic_id: "count", title: "Adding Small Sets", short_explanation: "Combine two groups and count all the objects.", is_sample: false, order_index: 2 },
    { id: "l3", topic_id: "words", title: "Common Sight Words", short_explanation: "Recognize familiar words in a sentence.", is_sample: true, order_index: 1 },
    { id: "l4", topic_id: "tens", title: "Tens and Ones", short_explanation: "A group of ten can be represented as a ten.", is_sample: false, order_index: 1 },
  ],
  objectives: [
    { id: "o1", lesson_id: "l1", description: "Count ten objects with one-to-one correspondence" },
    { id: "o2", lesson_id: "l2", description: "Add two sets with a total up to ten" },
    { id: "o3", lesson_id: "l3", description: "Read common sight words in context" },
    { id: "o4", lesson_id: "l4", description: "Identify tens and ones in a two-digit number" },
  ],
  questions: [
    ...Array.from({ length: 10 }, (_, i) => ({ id: `q1-${i}`, lesson_id: "l1", is_assignment: i >= 5, is_sample: false, status: "approved" as const })),
    ...Array.from({ length: 8 }, (_, i) => ({ id: `q2-${i}`, lesson_id: "l2", is_assignment: i >= 4, is_sample: false, status: i === 0 ? "draft" as const : "approved" as const })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `q3-${i}`, lesson_id: "l3", is_assignment: i >= 3, is_sample: true, status: "draft" as const })),
    ...Array.from({ length: 10 }, (_, i) => ({ id: `q4-${i}`, lesson_id: "l4", is_assignment: i >= 5, is_sample: false, status: "approved" as const })),
  ],
  candidates: [
    { id: "c1", lesson_id: "l1", youtube_id: "synthetic-primary", status: "approved", made_for_kids: true, has_captions: true, embeddable: true },
    { id: "c2", lesson_id: "l1", youtube_id: "synthetic-backup", status: "approved", made_for_kids: true, has_captions: true, embeddable: true },
    { id: "c3", lesson_id: "l2", youtube_id: "synthetic-review", status: "in_review", made_for_kids: true, has_captions: true, embeddable: true },
    { id: "c4", lesson_id: "l4", youtube_id: "synthetic-stale", status: "stale", made_for_kids: true, has_captions: true, embeddable: true },
  ],
  resources: [
    { id: "r1", lesson_id: "l1", primary_youtube_id: "synthetic-primary", fallback_youtube_id: "synthetic-backup", status: "approved", rank: 1, candidate_id: "c1", isPlaceholder: false },
    { id: "r2", lesson_id: "l1", primary_youtube_id: "synthetic-backup", fallback_youtube_id: null, status: "approved", rank: 2, candidate_id: "c2", isPlaceholder: false },
    { id: "r3", lesson_id: "l3", primary_youtube_id: "synthetic-placeholder", fallback_youtube_id: null, status: "approved", rank: 1, candidate_id: null, isPlaceholder: true },
  ],
};

export const PREVIEW_CURRICULUM_READINESS = buildCurriculumReadiness(source, new Date("2026-12-28T10:00:00Z"));
export const PREVIEW_EMPTY_CURRICULUM = buildCurriculumReadiness({
  ...source, lessons: [], objectives: [], questions: [], candidates: [], resources: [],
}, new Date("2026-12-28T10:00:00Z"));
