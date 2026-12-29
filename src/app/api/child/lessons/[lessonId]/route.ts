import { randomInt } from "node:crypto";
import { type NextRequest } from "next/server";
import { noStoreJson, requireEligibleChildLesson } from "@/lib/supabase/child-access";
import { sanitizeLessonBundleForChild } from "@/modules/curriculum";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ lessonId: string }> }
) {
  const { lessonId } = await context.params;
  const result = await requireEligibleChildLesson({
    request,
    lessonId,
    allowActiveInProgressUnderDailyLimit: true,
  });

  if (!result.ok) return result.response;

  return noStoreJson({
    child: result.child,
    lesson: sanitizeLessonBundleForChild(result.lesson, (max) => randomInt(max)),
    workingLevel: result.workingLevel,
    progressState: result.progressState,
    dailyLimitReached: result.dailyLimitStatus.limitReached,
    nextRecommendedLesson: result.nextRecommendedLesson,
    sessionProgress: {
      runId: result.sessionProgress.runId,
      currentStep: result.sessionProgress.currentStep,
      currentQuestionIndex: result.sessionProgress.currentQuestionIndex,
      answeredQuestionIds: Array.from(result.sessionProgress.answeredQuestionIds),
      assignmentScore: result.sessionProgress.assignmentScore,
      eventsRecordedCount: result.sessionProgress.eventsRecordedCount,
    },
  });
}
