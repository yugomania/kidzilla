/** A read-only pilot curriculum checklist. This never publishes or unlocks lessons. */
import type { GradeLevel, QuestionStatus, ResourceStatus, SubjectCode, VideoCandidateStatus } from "@/types/database.types";

export const MIN_PILOT_PRACTICE_QUESTIONS = 5;
export const MIN_PILOT_ASSIGNMENT_QUESTIONS = 5;

export type ReadinessIssue =
  | "sample"
  | "missing_hierarchy"
  | "missing_explanation"
  | "missing_objectives"
  | "missing_primary"
  | "missing_backup"
  | "practice_shortfall"
  | "assignment_shortfall";

export const READINESS_ISSUE_LABELS: Record<ReadinessIssue, string> = {
  sample: "Sample lesson — replace or review",
  missing_hierarchy: "Curriculum hierarchy incomplete",
  missing_explanation: "Short explanation missing",
  missing_objectives: "Learning objectives missing",
  missing_primary: "Approved primary video missing",
  missing_backup: "Approved backup video missing",
  practice_shortfall: "Fewer than 5 approved practice questions",
  assignment_shortfall: "Fewer than 5 approved assignment questions",
};

export interface ReadinessSource {
  levels: ReadonlyArray<{ id: string; code: GradeLevel; name: string }>;
  subjects: ReadonlyArray<{ id: string; level_id: string; code: SubjectCode; name: string }>;
  strands: ReadonlyArray<{ id: string; subject_id: string; title: string }>;
  topics: ReadonlyArray<{ id: string; strand_id: string; title: string }>;
  lessons: ReadonlyArray<{ id: string; topic_id: string; title: string; short_explanation: string; is_sample: boolean; order_index: number }>;
  objectives: ReadonlyArray<{ id: string; lesson_id: string; description: string }>;
  questions: ReadonlyArray<{ id: string; lesson_id: string; is_assignment: boolean; is_sample: boolean; status: QuestionStatus }>;
  resources: ReadonlyArray<{ id: string; lesson_id: string; primary_youtube_id: string; fallback_youtube_id: string | null; status: ResourceStatus; rank: number; candidate_id: string | null; isPlaceholder: boolean }>;
  candidates: ReadonlyArray<{ id: string; lesson_id: string; youtube_id: string; status: VideoCandidateStatus; made_for_kids: boolean; has_captions: boolean; embeddable: boolean }>;
}

export interface LessonReadiness {
  id: string;
  title: string;
  level: GradeLevel | null;
  levelName: string;
  subject: SubjectCode | null;
  subjectName: string;
  strand: string;
  topic: string;
  shortExplanation: string;
  objectives: string[];
  approvedPractice: number;
  approvedAssignment: number;
  draftQuestions: number;
  pendingVideoCandidates: number;
  primaryReviewed: boolean;
  backupReviewed: boolean;
  isSample: boolean;
  issues: ReadinessIssue[];
  checklistComplete: boolean;
}

export interface CurriculumReadiness {
  checkedAt: string;
  lessons: LessonReadiness[];
  totals: {
    lessons: number;
    checklistComplete: number;
    needsReview: number;
    sampleLessons: number;
    draftQuestions: number;
    pendingVideoCandidates: number;
  };
}

function groupByLesson<T extends { lesson_id: string }>(items: ReadonlyArray<T>): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const current = groups.get(item.lesson_id);
    if (current) current.push(item);
    else groups.set(item.lesson_id, [item]);
  }
  return groups;
}

export function buildCurriculumReadiness(source: ReadinessSource, now = new Date()): CurriculumReadiness {
  const levels = new Map(source.levels.map(row => [row.id, row]));
  const subjects = new Map(source.subjects.map(row => [row.id, row]));
  const strands = new Map(source.strands.map(row => [row.id, row]));
  const topics = new Map(source.topics.map(row => [row.id, row]));
  const objectives = groupByLesson(source.objectives);
  const questions = groupByLesson(source.questions);
  const resources = groupByLesson(source.resources);
  const candidates = groupByLesson(source.candidates);
  const candidateById = new Map(source.candidates.map(row => [row.id, row]));

  const lessons = source.lessons.map((lesson): LessonReadiness => {
    const topic = topics.get(lesson.topic_id);
    const strand = topic ? strands.get(topic.strand_id) : undefined;
    const subject = strand ? subjects.get(strand.subject_id) : undefined;
    const level = subject ? levels.get(subject.level_id) : undefined;
    const lessonObjectives = (objectives.get(lesson.id) ?? []).map(row => row.description.trim()).filter(Boolean);
    const questionRows = questions.get(lesson.id) ?? [];
    const approved = questionRows.filter(row => row.status === "approved" && !row.is_sample);
    const approvedPractice = approved.filter(row => !row.is_assignment).length;
    const approvedAssignment = approved.filter(row => row.is_assignment).length;
    const candidateRows = candidates.get(lesson.id) ?? [];

    // Require an approved resource AND matching, reviewed child-safe candidate metadata.
    // Seeded/unlinked resources remain visible as checklist gaps, not false green lights.
    const reviewed = (resources.get(lesson.id) ?? []).filter(resource => {
      const candidate = resource.candidate_id ? candidateById.get(resource.candidate_id) : undefined;
      return resource.status === "approved" && resource.primary_youtube_id.length > 0 &&
        !resource.isPlaceholder &&
        !!candidate && candidate.lesson_id === lesson.id && candidate.youtube_id === resource.primary_youtube_id &&
        candidate.status === "approved" && candidate.made_for_kids && candidate.has_captions && candidate.embeddable;
    });
    const primary = reviewed.find(row => row.rank === 1);
    const backup = primary && reviewed.find(row =>
      row.rank === 2 && row.primary_youtube_id === primary.fallback_youtube_id &&
      row.primary_youtube_id !== primary.primary_youtube_id
    );
    const issues: ReadinessIssue[] = [];
    if (lesson.is_sample) issues.push("sample");
    if (!topic || !strand || !subject || !level) issues.push("missing_hierarchy");
    if (!lesson.short_explanation.trim()) issues.push("missing_explanation");
    if (!lessonObjectives.length) issues.push("missing_objectives");
    if (!primary) issues.push("missing_primary");
    if (!backup) issues.push("missing_backup");
    if (approvedPractice < MIN_PILOT_PRACTICE_QUESTIONS) issues.push("practice_shortfall");
    if (approvedAssignment < MIN_PILOT_ASSIGNMENT_QUESTIONS) issues.push("assignment_shortfall");

    return {
      id: lesson.id,
      title: lesson.title,
      level: level?.code ?? null,
      levelName: level?.name ?? "Unassigned grade",
      subject: subject?.code ?? null,
      subjectName: subject?.name ?? "Unassigned subject",
      strand: strand?.title ?? "Unassigned strand",
      topic: topic?.title ?? "Unassigned topic",
      shortExplanation: lesson.short_explanation,
      objectives: lessonObjectives,
      approvedPractice, approvedAssignment,
      draftQuestions: questionRows.filter(row => row.status === "draft").length,
      pendingVideoCandidates: candidateRows.filter(row => row.status === "in_review" || row.status === "discovered" || row.status === "stale").length,
      primaryReviewed: Boolean(primary), backupReviewed: Boolean(backup),
      isSample: lesson.is_sample,
      issues, checklistComplete: issues.length === 0,
    };
  }).sort((a, b) =>
    Number(a.checklistComplete) - Number(b.checklistComplete) ||
    a.levelName.localeCompare(b.levelName) ||
    a.subjectName.localeCompare(b.subjectName) ||
    a.topic.localeCompare(b.topic) ||
    a.title.localeCompare(b.title)
  );

  const checklistComplete = lessons.filter(lesson => lesson.checklistComplete).length;
  return {
    checkedAt: now.toISOString(),
    lessons,
    totals: {
      lessons: lessons.length, checklistComplete,
      needsReview: lessons.length - checklistComplete,
      sampleLessons: lessons.filter(lesson => lesson.isSample).length,
      draftQuestions: source.questions.filter(row => row.status === "draft").length,
      pendingVideoCandidates: source.candidates.filter(row => row.status === "in_review" || row.status === "discovered" || row.status === "stale").length,
    },
  };
}
