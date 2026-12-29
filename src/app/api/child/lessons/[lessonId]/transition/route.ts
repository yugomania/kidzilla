import { isSameOriginMutation } from "@/lib/request-origin";
import { type NextRequest } from "next/server";
import { noStoreJson, requireEligibleChildLesson } from "@/lib/supabase/child-access";
import { buildChildProjections } from "@/modules/analytics";
import { LESSON_UUID_REGEX } from "@/modules/curriculum";
import { fetchChildRewards, syncChildRewardsAndMark } from "@/modules/rewards";
import {
  canTransitionStep,
  LESSON_STEP_SEQUENCE,
  type LessonStep,
} from "@/modules/sessions";

interface StartLessonRunRow {
  out_run_id: string;
  out_current_step: LessonStep;
  out_status: string;
  out_created: boolean;
}

interface TransitionLessonRunRow {
  out_run_id: string;
  out_current_step: LessonStep;
  out_status: string;
}

interface CompleteLessonRunRow {
  out_run_id: string;
  out_assignment_score: number;
  out_assignment_total: number;
  out_already_completed: boolean;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ lessonId: string }> }
) {
  if (!isSameOriginMutation(request)) {
    return noStoreJson({ error: "Invalid request origin.", code: "INVALID_ORIGIN" }, 403);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return noStoreJson({ error: "Invalid request body.", code: "INVALID_BODY" }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return noStoreJson({ error: "Invalid request body.", code: "INVALID_BODY" }, 400);
  }

  const input = body as Record<string, unknown>;
  const fromStep = input.fromStep as LessonStep;
  const toStep = input.toStep as LessonStep;
  const runId = typeof input.runId === "string" ? input.runId.trim() : "";

  if (
    !LESSON_STEP_SEQUENCE.includes(fromStep) ||
    !LESSON_STEP_SEQUENCE.includes(toStep)
  ) {
    return noStoreJson(
      { error: "Invalid lesson step transition.", code: "INVALID_STEP" },
      400
    );
  }

  if (!canTransitionStep(fromStep, toStep)) {
    return noStoreJson(
      {
        error: `Illegal lesson state transition from '${fromStep}' to '${toStep}'.`,
        code: "INVALID_TRANSITION",
      },
      400
    );
  }

  const isStartingLesson = fromStep === "not_started" && toStep === "watching";
  const isCompletingAssignment = fromStep === "assignment" && toStep === "completed";

  if (!isStartingLesson && !LESSON_UUID_REGEX.test(runId)) {
    return noStoreJson(
      { error: "Invalid lesson session identifier.", code: "INVALID_RUN" },
      400
    );
  }

  const { lessonId } = await context.params;

  const auth = await requireEligibleChildLesson({
    request,
    lessonId,
    allowActiveInProgressUnderDailyLimit: isCompletingAssignment,
    completedRunIdForSyncRetry: isCompletingAssignment ? runId : undefined,
  });

  if (!auth.ok) return auth.response;

  try {
    // 1. Start (or idempotently join) active lesson run
    if (isStartingLesson) {
      const { data: startData, error: startErr } = await auth.serviceSupabase.rpc(
        "start_lesson_run",
        {
          p_child_id: auth.child.id,
          p_lesson_id: auth.lesson.id,
        }
      );

      if (startErr) {
        return noStoreJson(
          { error: "Could not start lesson.", code: "TRANSITION_FAILED" },
          500
        );
      }

      const row = (Array.isArray(startData) ? startData[0] : startData) as
        | StartLessonRunRow
        | null
        | undefined;

      if (!row?.out_run_id) {
        return noStoreJson(
          { error: "Could not start lesson.", code: "TRANSITION_FAILED" },
          500
        );
      }

      if (!row.out_created && row.out_current_step !== "watching") {
        return noStoreJson(
          {
            error: "Lesson step is out of sync. Please reload the lesson.",
            code: "STEP_MISMATCH",
            expectedStep: row.out_current_step,
            runId: row.out_run_id,
          },
          409
        );
      }

      try {
        await syncChildRewardsAndMark({
          supabase: auth.serviceSupabase,
          childId: auth.child.id,
        });
      } catch {
        // Transient reward sync failure must not block advancing a verified step;
        // completion will reconcile rewards idempotently.
      }

      return noStoreJson({
        runId: row.out_run_id,
        nextStep: "watching",
        rewards: null,
      });
    }

    // 2. Complete assignment transactionally (NEVER trust client-supplied assignmentScore)
    if (isCompletingAssignment) {
      const { data: completeData, error: completeErr } = await auth.serviceSupabase.rpc(
        "complete_verified_lesson_run",
        {
          p_child_id: auth.child.id,
          p_lesson_id: auth.lesson.id,
          p_run_id: runId,
        }
      );

      if (completeErr) {
        const msg = completeErr.message ?? "";
        if (msg.includes("Incomplete assignment")) {
          return noStoreJson(
            {
              error: "Please answer every assignment question before finishing the lesson.",
              code: "INCOMPLETE_ASSIGNMENT",
            },
            400
          );
        }
        if (
          msg.includes("Stale lesson run") ||
          msg.includes("Invalid or inactive lesson run")
        ) {
          return noStoreJson(
            {
              error: "Your lesson session is out of date. Please reload the lesson.",
              code: "INVALID_RUN",
            },
            409
          );
        }
        if (msg.includes("Lesson step mismatch")) {
          return noStoreJson(
            {
              error: "Lesson step is out of sync. Please reload the lesson.",
              code: "STEP_MISMATCH",
              expectedStep: auth.sessionProgress.currentStep,
            },
            409
          );
        }
        return noStoreJson(
          { error: "Could not complete lesson.", code: "TRANSITION_FAILED" },
          500
        );
      }

      const row = (Array.isArray(completeData) ? completeData[0] : completeData) as
        | CompleteLessonRunRow
        | null
        | undefined;

      if (!row?.out_run_id) {
        return noStoreJson(
          { error: "Could not complete lesson.", code: "TRANSITION_FAILED" },
          500
        );
      }

      let rewards = null;
      let rewardsSynced = true;
      let projectionsSynced = true;

      try {
        rewards = await syncChildRewardsAndMark({
          supabase: auth.serviceSupabase,
          childId: auth.child.id,
        });
      } catch {
        rewardsSynced = false;
        rewards = await fetchChildRewards({
          supabase: auth.serviceSupabase,
          childId: auth.child.id,
        }).catch(() => null);
      }

      try {
        await buildChildProjections({
          supabase: auth.serviceSupabase,
          childId: auth.child.id,
        });
      } catch {
        projectionsSynced = false;
      }

      return noStoreJson({
        runId: row.out_run_id,
        nextStep: "completed",
        assignmentScore: row.out_assignment_score,
        assignmentTotal: row.out_assignment_total,
        alreadyCompleted: row.out_already_completed,
        rewards,
        rewardsSynced,
        projectionsSynced,
        syncPending: !rewardsSynced || !projectionsSynced,
        nextRecommendedLesson: auth.nextRecommendedLesson,
      });
    }

    // 3. Mid-lesson transactional state transition (watching -> explained -> practising -> assignment)
    const { data: transitionData, error: transitionErr } = await auth.serviceSupabase.rpc(
      "transition_lesson_run",
      {
        p_child_id: auth.child.id,
        p_lesson_id: auth.lesson.id,
        p_run_id: runId,
        p_from_step: fromStep,
        p_to_step: toStep,
      }
    );

    if (transitionErr) {
      const msg = transitionErr.message ?? "";
      if (msg.includes("Invalid or inactive lesson run")) {
        return noStoreJson(
          {
            error: "Your lesson session is out of date. Please reload the lesson.",
            code: "INVALID_RUN",
          },
          409
        );
      }
      if (msg.includes("Lesson step mismatch")) {
        return noStoreJson(
          {
            error: "Lesson step is out of sync. Please reload the lesson.",
            code: "STEP_MISMATCH",
            expectedStep: auth.sessionProgress.currentStep,
          },
          409
        );
      }
      if (msg.includes("Invalid state transition")) {
        return noStoreJson(
          { error: msg, code: "INVALID_TRANSITION" },
          400
        );
      }
      return noStoreJson(
        { error: "Could not advance lesson step.", code: "TRANSITION_FAILED" },
        500
      );
    }

    const row = (Array.isArray(transitionData) ? transitionData[0] : transitionData) as
      | TransitionLessonRunRow
      | null
      | undefined;

    if (!row?.out_run_id) {
      return noStoreJson(
        { error: "Could not advance lesson step.", code: "TRANSITION_FAILED" },
        500
      );
    }

    try {
      await syncChildRewardsAndMark({
        supabase: auth.serviceSupabase,
        childId: auth.child.id,
      });
    } catch {
      // Transient reward sync failure must not block advancing a verified step;
      // completion will reconcile rewards idempotently.
    }

    return noStoreJson({
      runId: row.out_run_id,
      nextStep: row.out_current_step,
      rewards: null,
    });
  } catch {
    return noStoreJson(
      { error: "Could not advance lesson step.", code: "TRANSITION_FAILED" },
      500
    );
  }
}
