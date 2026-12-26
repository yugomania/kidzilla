import { type NextRequest } from "next/server";
import { noStoreJson, requireEligibleChildLesson } from "@/lib/supabase/child-access";
import { completeLessonAndUpdateProjections } from "@/modules/analytics";
import {
  DailyTimeLimitReachedError,
  evaluateCurrentRunAssignment,
  InvalidStateTransitionError,
  LESSON_STEP_SEQUENCE,
  performLessonTransition,
  type LessonStep,
} from "@/modules/sessions";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ lessonId: string }> }
) {
  if (request.headers.get("origin") !== request.nextUrl.origin) {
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

  if (
    !LESSON_STEP_SEQUENCE.includes(fromStep) ||
    !LESSON_STEP_SEQUENCE.includes(toStep)
  ) {
    return noStoreJson(
      { error: "Invalid lesson step transition.", code: "INVALID_STEP" },
      400
    );
  }

  const { lessonId } = await context.params;
  const isCompletingAssignment = fromStep === "assignment" && toStep === "completed";

  const auth = await requireEligibleChildLesson({
    request,
    lessonId,
    allowActiveInProgressUnderDailyLimit: isCompletingAssignment,
  });

  if (!auth.ok) return auth.response;

  // Enforce authoritative server-side step state (prevents step skipping and duplicate completion)
  if (auth.sessionProgress.currentStep !== fromStep) {
    return noStoreJson(
      {
        error: "Lesson step is out of sync. Please reload the lesson.",
        code: "STEP_MISMATCH",
        expectedStep: auth.sessionProgress.currentStep,
      },
      409
    );
  }

  try {
    if (isCompletingAssignment) {
      // Never trust client-supplied assignmentScore; compute strictly from current-run verified attempts
      const evaluation = evaluateCurrentRunAssignment({
        currentRunAttempts: auth.sessionProgress.currentRunAttempts,
        assignmentQuestionIds: auth.lesson.assignmentQuestions.map((q) => q.id),
      });

      if (!evaluation.complete) {
        return noStoreJson(
          {
            error: "Please answer every assignment question before finishing the lesson.",
            code: "INCOMPLETE_ASSIGNMENT",
            missingCount: evaluation.missingQuestionIds.length,
          },
          400
        );
      }

      const { rewards } = await completeLessonAndUpdateProjections({
        supabase: auth.serviceSupabase,
        activeChildId: auth.child.id,
        targetChildId: auth.child.id,
        lessonId: auth.lesson.id,
        assignmentScore: evaluation.score,
        assignmentTotal: evaluation.total,
      });

      return noStoreJson({
        nextStep: toStep,
        assignmentScore: evaluation.score,
        assignmentTotal: evaluation.total,
        rewards,
      });
    }

    const { nextStep } = await performLessonTransition({
      supabase: auth.serviceSupabase,
      activeChildId: auth.child.id,
      targetChildId: auth.child.id,
      lessonId: auth.lesson.id,
      fromStep,
      toStep,
      enforceDailyTimeLimit: fromStep === "not_started" && toStep === "watching",
    });

    return noStoreJson({ nextStep, rewards: null });
  } catch (err) {
    if (err instanceof DailyTimeLimitReachedError) {
      return noStoreJson(
        {
          error: "Learning time is finished for today.",
          code: "daily_limit_reached",
          childName: auth.child.first_name,
          dailyLimitMinutes: auth.child.daily_time_limit_minutes,
        },
        403
      );
    }
    if (err instanceof InvalidStateTransitionError) {
      return noStoreJson({ error: err.message, code: "INVALID_TRANSITION" }, 400);
    }
    return noStoreJson(
      { error: "Could not advance lesson step.", code: "TRANSITION_FAILED" },
      500
    );
  }
}
