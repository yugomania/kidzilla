import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LESSON_STEP_SEQUENCE,
  canTransitionStep,
  assertValidTransition,
  getNextStep,
  performLessonTransition,
  deriveResumableLessonState,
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
});
