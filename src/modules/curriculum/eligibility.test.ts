import { describe, expect, it } from "vitest";
import {
  evaluateLessonEligibility,
  extractCompletedLessonIds,
  sanitizeLessonBundleForChild,
  type LessonBundle,
  type LessonSummary,
} from "@/modules/curriculum";

const LESSON_1_ID = "11111111-1111-4111-8111-111111111111";
const LESSON_2_ID = "22222222-2222-4222-8222-222222222222";
const LESSON_3_ID = "33333333-3333-4333-8333-333333333333";
const GRADE_2_LESSON_ID = "44444444-4444-4444-8444-444444444444";

function makeLesson(id: string, orderIndex: number): LessonSummary {
  return {
    id,
    topicId: "topic-1",
    title: `Lesson ${orderIndex}`,
    shortExplanation: `Explanation ${orderIndex}`,
    orderIndex,
    durationMinutes: 4,
    isSample: false,
  };
}

describe("curriculum lesson eligibility evaluator (pure unit tests)", () => {
  const grade1Lessons = [
    makeLesson(LESSON_1_ID, 1),
    makeLesson(LESSON_2_ID, 2),
    makeLesson(LESSON_3_ID, 3),
  ];

  it("allows the next available lesson at the child's working level", () => {
    const decision = evaluateLessonEligibility({
      lessonId: LESSON_2_ID,
      lessonExists: true,
      subjectWorkingLevelLessons: grade1Lessons,
      completedLessonIds: new Set([LESSON_1_ID]),
      workingLevel: "grade_1",
      dailyLimitReached: false,
    });

    expect(decision).toEqual({
      allowed: true,
      progressState: "available",
      workingLevel: "grade_1",
      dailyLimitReached: false,
    });
  });

  it("denies direct URL access to a locked lesson with 403 lesson_locked", () => {
    const decision = evaluateLessonEligibility({
      lessonId: LESSON_3_ID,
      lessonExists: true,
      subjectWorkingLevelLessons: grade1Lessons,
      completedLessonIds: new Set([LESSON_1_ID]),
      workingLevel: "grade_1",
      dailyLimitReached: false,
    });

    expect(decision).toMatchObject({
      allowed: false,
      reason: "lesson_locked",
      status: 403,
    });
  });

  it("denies access to a lesson outside the child's current subject working level", () => {
    const decision = evaluateLessonEligibility({
      lessonId: GRADE_2_LESSON_ID,
      lessonExists: true,
      subjectWorkingLevelLessons: grade1Lessons,
      completedLessonIds: new Set([LESSON_1_ID]),
      workingLevel: "grade_1",
      dailyLimitReached: false,
    });

    expect(decision).toMatchObject({
      allowed: false,
      reason: "wrong_working_level",
      status: 403,
    });
  });

  it("allows completed lesson replay when daily limit is not reached", () => {
    const decision = evaluateLessonEligibility({
      lessonId: LESSON_1_ID,
      lessonExists: true,
      subjectWorkingLevelLessons: grade1Lessons,
      completedLessonIds: new Set([LESSON_1_ID]),
      workingLevel: "grade_1",
      dailyLimitReached: false,
    });

    expect(decision).toEqual({
      allowed: true,
      progressState: "completed",
      workingLevel: "grade_1",
      dailyLimitReached: false,
    });
  });

  it("rejects invalid or malformed lesson IDs with 400 and missing UUIDs with 404", () => {
    expect(
      evaluateLessonEligibility({
        lessonId: "not-a-uuid",
        lessonExists: false,
        subjectWorkingLevelLessons: grade1Lessons,
        completedLessonIds: new Set(),
        workingLevel: "grade_1",
        dailyLimitReached: false,
      })
    ).toMatchObject({ allowed: false, reason: "invalid_lesson_id", status: 400 });

    expect(
      evaluateLessonEligibility({
        lessonId: LESSON_1_ID,
        lessonExists: false,
        subjectWorkingLevelLessons: grade1Lessons,
        completedLessonIds: new Set(),
        workingLevel: "grade_1",
        dailyLimitReached: false,
      })
    ).toMatchObject({ allowed: false, reason: "lesson_not_found", status: 404 });
  });

  it("enforces daily learning limits while allowing an active in-progress session when configured", () => {
    expect(
      evaluateLessonEligibility({
        lessonId: LESSON_1_ID,
        lessonExists: true,
        subjectWorkingLevelLessons: grade1Lessons,
        completedLessonIds: new Set(),
        workingLevel: "grade_1",
        dailyLimitReached: true,
      })
    ).toMatchObject({ allowed: false, reason: "daily_limit_reached", status: 403 });

    expect(
      evaluateLessonEligibility({
        lessonId: LESSON_1_ID,
        lessonExists: true,
        subjectWorkingLevelLessons: grade1Lessons,
        completedLessonIds: new Set(),
        workingLevel: "grade_1",
        dailyLimitReached: true,
        allowActiveInProgressUnderDailyLimit: true,
        hasActiveInProgressSession: true,
      })
    ).toMatchObject({ allowed: true, progressState: "available", dailyLimitReached: true });
  });

  it("extracts completed lesson IDs strictly from authoritative completion events", () => {
    const ids = extractCompletedLessonIds([
      { lesson_id: LESSON_1_ID, event_type: "step_transition", payload: { toStep: "watching" } },
      { lesson_id: LESSON_1_ID, event_type: "lesson_completed", payload: {} },
      { lesson_id: LESSON_2_ID, event_type: "step_transition", payload: { toStep: "completed" } },
      { lesson_id: LESSON_3_ID, event_type: "step_transition", payload: { toStep: "assignment" } },
    ]);

    expect(Array.from(ids)).toEqual([LESSON_1_ID, LESSON_2_ID]);
  });

  it("strips correctAnswer and explanation and shuffles tap_to_match pairs independently", () => {
    const bundle: LessonBundle = {
      id: LESSON_1_ID,
      topicId: "topic-1",
      subjectCode: "mathematics",
      gradeLevel: "grade_1",
      title: "Sample",
      shortExplanation: "Short",
      orderIndex: 1,
      durationSeconds: 180,
      primaryYoutubeId: "abc",
      fallbackYoutubeId: null,
      objectives: [],
      practiceQuestions: [
        {
          id: "q-mc",
          lessonId: LESSON_1_ID,
          type: "multiple_choice",
          prompt: "2 + 2?",
          options: ["3", "4", "5"],
          correctAnswer: "4",
          explanation: "Secret explanation",
          isAssignment: false,
          status: "approved",
          orderIndex: 1,
        },
      ],
      assignmentQuestions: [
        {
          id: "q-match",
          lessonId: LESSON_1_ID,
          type: "tap_to_match",
          prompt: "Match sums",
          options: [
            { left: "1+1", right: "2" },
            { left: "2+2", right: "4" },
            { left: "3+2", right: "5" },
          ],
          correctAnswer: JSON.stringify([
            { left: "1+1", right: "2" },
            { left: "2+2", right: "4" },
            { left: "3+2", right: "5" },
          ]),
          explanation: "Secret match explanation",
          isAssignment: true,
          status: "approved",
          orderIndex: 2,
        },
      ],
    };

    const sanitized = sanitizeLessonBundleForChild(bundle, () => 0);

    expect(sanitized.practiceQuestions[0].correctAnswer).toBe("");
    expect(sanitized.practiceQuestions[0].explanation).toBe("");
    expect(sanitized.assignmentQuestions[0].correctAnswer).toBe("");
    expect(sanitized.assignmentQuestions[0].explanation).toBe("");
    // Original bundle must not be mutated
    expect(bundle.practiceQuestions[0].correctAnswer).toBe("4");
    expect(bundle.assignmentQuestions[0].options).toEqual([
      { left: "1+1", right: "2" },
      { left: "2+2", right: "4" },
      { left: "3+2", right: "5" },
    ]);
    // With deterministic index=0 swap, shuffled columns rotate predictably
    expect(sanitized.assignmentQuestions[0].options).toEqual([
      { left: "2+2", right: "4" },
      { left: "3+2", right: "5" },
      { left: "1+1", right: "2" },
    ]);
  });
});
