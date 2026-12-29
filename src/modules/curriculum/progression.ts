import type { GradeLevel, LessonSummary } from "./index";

export type LessonProgressState = "completed" | "available" | "locked";

export interface SubjectDisplayMeta {
  code: string;
  title: string;
  roomName: string;
  tagline: string;
  theme: "coral" | "teal" | "lavender";
  mascot: "dinosaur" | "owl";
}

function toTitleCase(input: string): string {
  return input
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/**
 * Formats a grade level code (e.g. "grade_1") into a human-friendly label ("Grade 1").
 */
export function formatGradeLevelLabel(grade: GradeLevel): string {
  return toTitleCase(grade);
}

/**
 * Extensible subject display metadata resolver.
 * Supports Mathematics and English directly, plus a clean fallback for future subjects
 * without hardcoding rigid 2-subject limits across UI components.
 */
export function getSubjectDisplayMeta(subjectCode: string): SubjectDisplayMeta {
  const normalized = subjectCode.trim().toLowerCase();

  if (normalized === "mathematics" || normalized === "maths") {
    return {
      code: "mathematics",
      title: "Mathematics",
      roomName: "Number Workshop",
      tagline: "Counting, shapes & number puzzles",
      theme: "coral",
      mascot: "dinosaur",
    };
  }

  if (normalized === "english") {
    return {
      code: "english",
      title: "English",
      roomName: "Story Treehouse",
      tagline: "Stories, phonics & everyday words",
      theme: "teal",
      mascot: "owl",
    };
  }

  const label = toTitleCase(normalized || "learning");
  return {
    code: normalized || "learning",
    title: label,
    roomName: `${label} Room`,
    tagline: "Explore guided lessons & activities",
    theme: "lavender",
    mascot: "owl",
  };
}

export interface LessonWithProgress {
  lesson: LessonSummary;
  state: LessonProgressState;
  sequenceNumber: number;
}

/**
 * Computes sequential learning progression states for an ordered list of lessons:
 * - Completed lessons remain "completed" (replayable).
 * - The first uncompleted lesson is "available" (next up).
 * - Every subsequent uncompleted lesson is "locked".
 */
export function computeLessonProgression(
  lessons: LessonSummary[],
  completedLessonIds: ReadonlySet<string> | readonly string[]
): LessonWithProgress[] {
  const completedSet =
    completedLessonIds instanceof Set
      ? completedLessonIds
      : new Set<string>(completedLessonIds);

  let foundAvailable = false;

  return lessons.map((lesson, index) => {
    const sequenceNumber = index + 1;

    if (completedSet.has(lesson.id)) {
      return { lesson, state: "completed", sequenceNumber };
    }

    if (!foundAvailable) {
      foundAvailable = true;
      return { lesson, state: "available", sequenceNumber };
    }

    return { lesson, state: "locked", sequenceNumber };
  });
}

export interface ContinueLearningTarget {
  subjectCode: string;
  subjectTitle: string;
  roomName: string;
  workingLevel: GradeLevel;
  lesson: LessonSummary;
  completedInSubject: number;
  totalInSubject: number;
}

/**
 * Selects the next appropriate lesson to continue across the child's subjects.
 * Returns null when no lessons exist or every lesson has been completed.
 */
export function selectContinueLearningTarget(
  subjects: Array<{
    subjectCode: string;
    workingLevel: GradeLevel;
    lessons: LessonSummary[];
    completedLessonIds: ReadonlySet<string> | readonly string[];
  }>
): ContinueLearningTarget | null {
  for (const subject of subjects) {
    if (subject.lessons.length === 0) continue;

    const progressed = computeLessonProgression(
      subject.lessons,
      subject.completedLessonIds
    );
    const nextItem = progressed.find((item) => item.state === "available");

    if (nextItem) {
      const meta = getSubjectDisplayMeta(subject.subjectCode);
      const completedInSubject = progressed.filter(
        (item) => item.state === "completed"
      ).length;

      return {
        subjectCode: meta.code,
        subjectTitle: meta.title,
        roomName: meta.roomName,
        workingLevel: subject.workingLevel,
        lesson: nextItem.lesson,
        completedInSubject,
        totalInSubject: subject.lessons.length,
      };
    }
  }

  return null;
}
