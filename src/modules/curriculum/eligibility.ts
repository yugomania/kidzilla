import type { ApprovedLessonQuestion, GradeLevel, LessonBundle, LessonSummary } from "./index";
import { computeLessonProgression } from "./progression";

export const LESSON_UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LessonEligibilityDenialReason =
  | "invalid_lesson_id"
  | "lesson_not_found"
  | "wrong_working_level"
  | "lesson_locked"
  | "daily_limit_reached";

export type LessonEligibilityDecision =
  | {
      allowed: true;
      progressState: "completed" | "available";
      workingLevel: GradeLevel;
      dailyLimitReached: boolean;
    }
  | {
      allowed: false;
      reason: LessonEligibilityDenialReason;
      status: 400 | 403 | 404;
      message: string;
    };

/**
 * Extracts authoritative completed lesson IDs from append-only learning_events rows.
 */
export function extractCompletedLessonIds(
  events: ReadonlyArray<{
    lesson_id?: string | null;
    event_type?: string | null;
    payload?: Record<string, unknown> | null;
  }>
): Set<string> {
  const completedIds = new Set<string>();
  for (const ev of events) {
    if (!ev.lesson_id) continue;
    const payload = ev.payload ?? {};
    if (ev.event_type === "lesson_completed" || payload.toStep === "completed") {
      completedIds.add(ev.lesson_id);
    }
  }
  return completedIds;
}

/**
 * Authoritative pure lesson eligibility evaluator used by server-side guards.
 * Enforces:
 * 1. Valid UUID lesson ID
 * 2. Lesson exists in curriculum
 * 3. Lesson belongs to the child's current subject working level
 * 4. Sequential progression within that working level (completed lessons remain replayable)
 * 5. Daily learning limit (optionally letting an in-progress practising/assignment step finish)
 */
export function evaluateLessonEligibility(params: {
  lessonId: string;
  lessonExists: boolean;
  subjectWorkingLevelLessons: LessonSummary[];
  completedLessonIds: ReadonlySet<string> | readonly string[];
  workingLevel: GradeLevel;
  dailyLimitReached: boolean;
  allowActiveInProgressUnderDailyLimit?: boolean;
  hasActiveInProgressSession?: boolean;
}): LessonEligibilityDecision {
  if (!params.lessonId || !LESSON_UUID_REGEX.test(params.lessonId)) {
    return {
      allowed: false,
      reason: "invalid_lesson_id",
      status: 400,
      message: "Invalid lesson link.",
    };
  }

  if (!params.lessonExists) {
    return {
      allowed: false,
      reason: "lesson_not_found",
      status: 404,
      message: "Lesson unavailable.",
    };
  }

  const progression = computeLessonProgression(
    params.subjectWorkingLevelLessons,
    params.completedLessonIds
  );
  const entry = progression.find((item) => item.lesson.id === params.lessonId);

  if (!entry) {
    return {
      allowed: false,
      reason: "wrong_working_level",
      status: 403,
      message: "This lesson is not part of this learner's current working level.",
    };
  }

  if (entry.state === "locked") {
    return {
      allowed: false,
      reason: "lesson_locked",
      status: 403,
      message: "Complete the earlier lesson first to unlock this lesson.",
    };
  }

  if (
    params.dailyLimitReached &&
    !(params.allowActiveInProgressUnderDailyLimit && params.hasActiveInProgressSession)
  ) {
    return {
      allowed: false,
      reason: "daily_limit_reached",
      status: 403,
      message: "Learning time is finished for today.",
    };
  }

  return {
    allowed: true,
    progressState: entry.state,
    workingLevel: params.workingLevel,
    dailyLimitReached: params.dailyLimitReached,
  };
}

function shuffleWithRandomInt<T>(items: T[], randomIntFn: (max: number) => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomIntFn(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function normalizeMatchPairs(
  options: ApprovedLessonQuestion["options"]
): Array<{ left: string; right: string }> {
  return options
    .map((item) => {
      if (item && typeof item === "object" && "left" in item && "right" in item) {
        return {
          left: String(item.left ?? "").trim(),
          right: String(item.right ?? "").trim(),
        };
      }
      if (typeof item === "string") {
        const [left, right] = item.split(/->|=/);
        if (left && right) return { left: left.trim(), right: right.trim() };
      }
      return null;
    })
    .filter((pair): pair is { left: string; right: string } =>
      Boolean(pair && pair.left && pair.right)
    );
}

function sanitizeQuestionForChild(
  question: ApprovedLessonQuestion,
  randomIntFn: (max: number) => number
): ApprovedLessonQuestion {
  if (question.type === "tap_to_match") {
    const pairs = normalizeMatchPairs(question.options);
    const left = shuffleWithRandomInt(
      pairs.map((p) => p.left),
      randomIntFn
    );
    const right = shuffleWithRandomInt(
      pairs.map((p) => p.right),
      randomIntFn
    );
    return {
      ...question,
      correctAnswer: "",
      explanation: "",
      options: left.map((item, idx) => ({ left: item, right: right[idx] ?? "" })),
    };
  }

  return {
    ...question,
    correctAnswer: "",
    explanation: "",
  };
}

function defaultRandomInt(max: number): number {
  if (max <= 1) return 0;
  const array = new Uint32Array(1);
  const limit = Math.floor(0x100000000 / max) * max;
  let value: number;
  do {
    globalThis.crypto.getRandomValues(array);
    value = array[0];
  } while (value >= limit);
  return value % max;
}

/**
 * Strips correct answers and explanations from every question in a LessonBundle
 * and independently shuffles tap_to_match left/right columns with a CSPRNG
 * so answer keys are never exposed to the browser before submission.
 */
export function sanitizeLessonBundleForChild(
  bundle: LessonBundle,
  randomIntFn: (max: number) => number = defaultRandomInt
): LessonBundle {
  return {
    ...bundle,
    practiceQuestions: bundle.practiceQuestions.map((q) =>
      sanitizeQuestionForChild(q, randomIntFn)
    ),
    assignmentQuestions: bundle.assignmentQuestions.map((q) =>
      sanitizeQuestionForChild(q, randomIntFn)
    ),
  };
}
