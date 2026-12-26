import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LESSON_STEP_SEQUENCE,
  canTransitionStep,
  assertValidTransition,
  getNextStep,
  performLessonTransition,
  deriveLessonStateFromActiveRun,
  deriveResumableLessonState,
  evaluateCurrentRunAssignment,
  calculateActiveTimeSecondsForDay,
  evaluateDailyTimeLimit,
  ACTIVE_TIME_GAP_CAP_SECONDS,
  InvalidStateTransitionError,
  ChildOwnershipMismatchError,
  type LessonStep,
  type TransitionEventRecord,
} from "./index";

function createMockSupabase() {
  const insertedBatches: Array<{ table: string; rows: TransitionEventRecord[] }> = [];
  const supabase = {
    from(table: string) {
      return {
        insert: async (rows: TransitionEventRecord[]) => {
          insertedBatches.push({ table, rows });
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;

  return { supabase, insertedBatches };
}

describe("Sessions Module - Lesson Player State Machine", () => {
  it("allows exact sequential teaching loop transitions", () => {
    expect(canTransitionStep("not_started", "watching")).toBe(true);
    expect(canTransitionStep("watching", "explained")).toBe(true);
    expect(canTransitionStep("explained", "practising")).toBe(true);
    expect(canTransitionStep("practising", "assignment")).toBe(true);
    expect(canTransitionStep("assignment", "completed")).toBe(true);
  });

  it("identifies correct next step along the complete loop", () => {
    expect(getNextStep("not_started")).toBe("watching");
    expect(getNextStep("watching")).toBe("explained");
    expect(getNextStep("explained")).toBe("practising");
    expect(getNextStep("practising")).toBe("assignment");
    expect(getNextStep("assignment")).toBe("completed");
    expect(getNextStep("completed")).toBeNull();
  });

  it("rejects all illegal transitions across the full 6x6 state matrix", () => {
    const allowedPairs = new Set([
      "not_started->watching",
      "watching->explained",
      "explained->practising",
      "practising->assignment",
      "assignment->completed",
    ]);

    for (const from of LESSON_STEP_SEQUENCE) {
      for (const to of LESSON_STEP_SEQUENCE) {
        const pair = `${from}->${to}`;
        const expected = allowedPairs.has(pair);
        expect(canTransitionStep(from, to)).toBe(expected);
        if (!expected) {
          expect(() => assertValidTransition(from, to)).toThrow(InvalidStateTransitionError);
        }
      }
    }
  });

  it("writes an append-only learning_events row on every valid transition and blocks illegal or cross-child transitions", async () => {
    const { supabase, insertedBatches } = createMockSupabase();
    let step: LessonStep = "not_started";

    while (true) {
      const next = getNextStep(step);
      if (!next) break;
      const result = await performLessonTransition({
        supabase,
        activeChildId: "child-1",
        targetChildId: "child-1",
        lessonId: "lesson-1",
        fromStep: step,
        toStep: next,
        assignmentScore: 3,
        assignmentTotal: 3,
      });
      step = result.nextStep;
    }

    expect(step).toBe("completed");
    expect(insertedBatches).toHaveLength(5);
    expect(insertedBatches.every((b) => b.table === "learning_events")).toBe(true);

    // First 4 transitions write 1 step_transition event; final transition writes step_transition + lesson_completed
    expect(insertedBatches[0].rows[0].payload).toMatchObject({
      fromStep: "not_started",
      toStep: "watching",
    });
    expect(insertedBatches[4].rows).toHaveLength(2);
    expect(insertedBatches[4].rows[0].event_type).toBe("step_transition");
    expect(insertedBatches[4].rows[1].event_type).toBe("lesson_completed");

    // Illegal transition writes nothing and throws
    await expect(
      performLessonTransition({
        supabase,
        activeChildId: "child-1",
        targetChildId: "child-1",
        lessonId: "lesson-1",
        fromStep: "not_started",
        toStep: "completed",
      })
    ).rejects.toThrow(InvalidStateTransitionError);

    // Cross-child attempt writes nothing and throws
    await expect(
      performLessonTransition({
        supabase,
        activeChildId: "child-1",
        targetChildId: "child-2",
        lessonId: "lesson-1",
        fromStep: "not_started",
        toStep: "watching",
      })
    ).rejects.toThrow(ChildOwnershipMismatchError);

    expect(insertedBatches).toHaveLength(5);
  });

  it("resumes mid-lesson from append-only learning_events and attempts, and starts fresh after completion", () => {
    const inPractice = deriveResumableLessonState({
      events: [
        {
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-11-25T10:00:00.000Z",
        },
        {
          event_type: "step_transition",
          payload: { fromStep: "watching", toStep: "explained" },
          created_at: "2026-11-25T10:03:00.000Z",
        },
        {
          event_type: "step_transition",
          payload: { fromStep: "explained", toStep: "practising" },
          created_at: "2026-11-25T10:04:00.000Z",
        },
      ],
      attempts: [
        { question_id: "p1", is_correct: true, created_at: "2026-11-25T10:04:30.000Z" },
      ],
      practiceQuestionIds: ["p1", "p2", "p3"],
      assignmentQuestionIds: ["a1", "a2"],
    });

    expect(inPractice.currentStep).toBe("practising");
    expect(inPractice.currentQuestionIndex).toBe(1);
    expect(inPractice.answeredQuestionIds.has("p1")).toBe(true);

    const inAssignment = deriveResumableLessonState({
      events: [
        {
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-11-25T11:00:00.000Z",
        },
        {
          event_type: "step_transition",
          payload: { fromStep: "practising", toStep: "assignment" },
          created_at: "2026-11-25T11:05:00.000Z",
        },
      ],
      attempts: [
        { question_id: "a1", is_correct: true, created_at: "2026-11-25T11:05:30.000Z" },
      ],
      practiceQuestionIds: ["p1"],
      assignmentQuestionIds: ["a1", "a2"],
    });

    expect(inAssignment.currentStep).toBe("assignment");
    expect(inAssignment.assignmentScore).toBe(1);
    expect(inAssignment.currentQuestionIndex).toBe(1);

    const afterCompletion = deriveResumableLessonState({
      events: [
        {
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-11-25T09:00:00.000Z",
        },
        {
          event_type: "lesson_completed",
          payload: { starsEarned: 50 },
          created_at: "2026-11-25T09:10:00.000Z",
        },
      ],
      attempts: [{ question_id: "a1", is_correct: true, created_at: "2026-11-25T09:09:00.000Z" }],
      practiceQuestionIds: ["p1"],
      assignmentQuestionIds: ["a1"],
    });

    expect(afterCompletion.currentStep).toBe("not_started");
    expect(afterCompletion.answeredQuestionIds.size).toBe(0);
    expect(afterCompletion.assignmentScore).toBe(0);
  });

  it("caps single idle tab gaps when tracking daily active time and triggers limit once exceeded", () => {
    const timestamps = [
      "2026-11-27T09:00:00Z", // 10:00 WAT
      "2026-11-27T09:02:00Z", // +120s
      "2026-11-27T11:30:00Z", // +2h28m idle tab gap -> capped at ACTIVE_TIME_GAP_CAP_SECONDS (180s)
      "2026-11-27T11:31:00Z", // +60s -> total 360s = 6 min
    ];

    const activeSeconds = calculateActiveTimeSecondsForDay({
      eventTimestampsIso: timestamps,
      targetDateYYYYMMDD: "2026-11-27",
      timeZone: "Africa/Lagos",
    });

    expect(activeSeconds).toBe(120 + ACTIVE_TIME_GAP_CAP_SECONDS + 60);

    const underLimit = evaluateDailyTimeLimit({
      eventTimestampsIso: timestamps,
      dailyLimitMinutes: 10,
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-27T12:00:00Z"),
    });
    expect(underLimit.limitReached).toBe(false);

    const atOrOverLimit = evaluateDailyTimeLimit({
      eventTimestampsIso: timestamps,
      dailyLimitMinutes: 6,
      timeZone: "Africa/Lagos",
      now: new Date("2026-11-27T12:00:00Z"),
    });
    expect(atOrOverLimit.limitReached).toBe(true);
  });

  it("counts watching-step active time up to the primary video known duration (duration_seconds) rather than 3-minute cap", () => {
    const videoDurations = new Map([["lesson-video-8min", 480]]); // 8-minute video (480s)

    const seconds7MinWatch = calculateActiveTimeSecondsForDay({
      events: [
        {
          lessonId: "lesson-video-8min",
          eventType: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          createdAt: "2026-11-27T09:00:00Z",
        },
        {
          lessonId: "lesson-video-8min",
          eventType: "step_transition",
          payload: { fromStep: "watching", toStep: "explained" },
          createdAt: "2026-11-27T09:07:00Z", // 7 minutes watching (420s <= 480s)
        },
        {
          lessonId: "lesson-video-8min",
          eventType: "step_transition",
          payload: { fromStep: "explained", toStep: "practising" },
          createdAt: "2026-11-27T09:37:00Z", // 30 minutes idle on explanation -> capped at 180s
        },
      ],
      targetDateYYYYMMDD: "2026-11-27",
      timeZone: "Africa/Lagos",
      videoDurationSecondsByLessonId: videoDurations,
    });

    // 420s full video watching + 180s capped explanation gap = 600s (10 minutes)
    expect(seconds7MinWatch).toBe(420 + 180);

    // Leaving tab idle during watching (e.g. 30 minutes) caps at the video's 480s duration
    const secondsIdleDuringWatch = calculateActiveTimeSecondsForDay({
      events: [
        {
          lessonId: "lesson-video-8min",
          eventType: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          createdAt: "2026-11-27T09:00:00Z",
        },
        {
          lessonId: "lesson-video-8min",
          eventType: "step_transition",
          payload: { fromStep: "watching", toStep: "explained" },
          createdAt: "2026-11-27T09:30:00Z",
        },
      ],
      targetDateYYYYMMDD: "2026-11-27",
      timeZone: "Africa/Lagos",
      videoDurationSecondsByLessonId: videoDurations,
    });

    expect(secondsIdleDuringWatch).toBe(480);
  });

  it("isolates historical attempts during lesson replay and rejects incomplete assignments", () => {
    const replayState = deriveResumableLessonState({
      events: [
        // Completed Run 1
        {
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-12-20T09:00:00Z",
        },
        {
          event_type: "lesson_completed",
          payload: { assignmentScore: 2, assignmentTotal: 2 },
          created_at: "2026-12-20T09:10:00Z",
        },
        // Replay Run 2 (currently in assignment)
        {
          event_type: "step_transition",
          payload: { fromStep: "not_started", toStep: "watching" },
          created_at: "2026-12-26T09:00:00Z",
        },
        {
          event_type: "step_transition",
          payload: { fromStep: "practising", toStep: "assignment" },
          created_at: "2026-12-26T09:05:00Z",
        },
      ],
      attempts: [
        // Historical Run 1 attempts — MUST be ignored in Run 2
        { question_id: "a1", is_correct: true, attempted_at: "2026-12-20T09:08:00Z" },
        { question_id: "a2", is_correct: true, attempted_at: "2026-12-20T09:09:00Z" },
        // Current Run 2: only a1 answered (incorrectly first, then resubmitted correctly)
        { question_id: "a1", is_correct: false, attempted_at: "2026-12-26T09:06:00Z" },
        { question_id: "a1", is_correct: true, attempted_at: "2026-12-26T09:07:00Z" },
      ],
      practiceQuestionIds: ["p1"],
      assignmentQuestionIds: ["a1", "a2"],
    });

    expect(replayState.currentStep).toBe("assignment");
    expect(replayState.runStartAt).toBe("2026-12-26T09:00:00Z");
    expect(replayState.currentRunAttempts).toHaveLength(2);

    const evalResult = evaluateCurrentRunAssignment({
      currentRunAttempts: replayState.currentRunAttempts,
      assignmentQuestionIds: ["a1", "a2"],
    });
    expect(evalResult).toEqual({
      complete: false,
      missingQuestionIds: ["a2"],
      score: 0, // First attempt for a1 in Run 2 was false; resubmission does not inflate score
      total: 2,
    });
  });

  it("derives resumable state strictly from an active lesson_runs row and resets cleanly when null or completed", () => {
    const emptyFromNull = deriveLessonStateFromActiveRun({
      activeRun: null,
      runAttempts: [{ question_id: "a1", is_correct: true }],
      practiceQuestionIds: ["p1"],
      assignmentQuestionIds: ["a1"],
    });
    expect(emptyFromNull.runId).toBeNull();
    expect(emptyFromNull.currentStep).toBe("not_started");
    expect(emptyFromNull.answeredQuestionIds.size).toBe(0);

    const emptyFromCompleted = deriveLessonStateFromActiveRun({
      activeRun: {
        id: "run-done",
        current_step: "completed",
        started_at: "2026-12-26T08:00:00Z",
      },
      runAttempts: [{ question_id: "a1", is_correct: true }],
      practiceQuestionIds: ["p1"],
      assignmentQuestionIds: ["a1"],
    });
    expect(emptyFromCompleted.runId).toBeNull();
    expect(emptyFromCompleted.currentStep).toBe("not_started");

    const resumed = deriveLessonStateFromActiveRun({
      activeRun: {
        id: "run-active-1",
        current_step: "assignment",
        started_at: "2026-12-26T10:00:00Z",
      },
      runAttempts: [
        { question_id: "a1", is_correct: false, attempted_at: "2026-12-26T10:05:00Z" },
        { question_id: "a1", is_correct: true, attempted_at: "2026-12-26T10:06:00Z" },
      ],
      practiceQuestionIds: ["p1"],
      assignmentQuestionIds: ["a1", "a2"],
    });
    expect(resumed.runId).toBe("run-active-1");
    expect(resumed.currentStep).toBe("assignment");
    expect(resumed.answeredQuestionIds.has("a1")).toBe(true);
    expect(resumed.currentQuestionIndex).toBe(1);
    expect(resumed.assignmentScore).toBe(0);
  });
});
