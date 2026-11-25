import { describe, it, expect } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  LESSON_STEP_SEQUENCE,
  canTransitionStep,
  assertValidTransition,
  getNextStep,
  performLessonTransition,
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
});
