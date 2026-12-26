import { type NextRequest } from "next/server";
import { noStoreJson, requireEligibleChildLesson } from "@/lib/supabase/child-access";
import {
  evaluateAnswer,
  updateObjectiveMasteryAndProposeLevel,
} from "@/modules/assessment";
import { LESSON_UUID_REGEX } from "@/modules/curriculum";
import { checkChildDailyTimeLimit } from "@/modules/sessions";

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
  const questionId = typeof input.questionId === "string" ? input.questionId.trim() : "";
  const givenAnswer = typeof input.givenAnswer === "string" ? input.givenAnswer : "";
  const submissionId =
    typeof input.submissionId === "string" ? input.submissionId.trim() : "";

  if (
    !LESSON_UUID_REGEX.test(questionId) ||
    !LESSON_UUID_REGEX.test(submissionId) ||
    !givenAnswer.trim() ||
    givenAnswer.length > 4096
  ) {
    return noStoreJson(
      { error: "Invalid answer submission.", code: "INVALID_SUBMISSION" },
      400
    );
  }

  const { lessonId } = await context.params;
  const auth = await requireEligibleChildLesson({
    request,
    lessonId,
    allowActiveInProgressUnderDailyLimit: true,
  });

  if (!auth.ok) return auth.response;

  // Authoritative lookup strictly among approved questions belonging to this eligible lesson
  const question = [
    ...auth.lesson.practiceQuestions,
    ...auth.lesson.assignmentQuestions,
  ].find((q) => q.id === questionId);

  if (!question) {
    return noStoreJson(
      { error: "Question unavailable.", code: "QUESTION_NOT_FOUND" },
      404
    );
  }

  const isCorrect = evaluateAnswer(question.type, givenAnswer, question.correctAnswer);

  const { data: savedCorrect, error: rpcError } = await auth.serviceSupabase.rpc(
    "save_verified_attempt",
    {
      p_child_id: auth.child.id,
      p_lesson_id: auth.lesson.id,
      p_question_id: question.id,
      p_submission_id: submissionId,
      p_given_answer: givenAnswer,
      p_is_correct: isCorrect,
    }
  );

  if (rpcError) {
    if (rpcError.message?.includes("Submission identifier already used")) {
      return noStoreJson(
        { error: "Submission identifier already used.", code: "SUBMISSION_CONFLICT" },
        409
      );
    }
    return noStoreJson(
      { error: "Could not save your answer.", code: "ATTEMPT_FAILED" },
      500
    );
  }

  if (typeof savedCorrect !== "boolean") {
    return noStoreJson(
      { error: "Could not save your answer.", code: "ATTEMPT_FAILED" },
      500
    );
  }

  try {
    await updateObjectiveMasteryAndProposeLevel({
      supabase: auth.serviceSupabase,
      childId: auth.child.id,
      lessonId: auth.lesson.id,
      questionId: question.id,
    });
  } catch {
    // Mastery projection refresh is advisory and must never block the learner
  }

  const limitStatus = await checkChildDailyTimeLimit({
    supabase: auth.serviceSupabase,
    childId: auth.child.id,
  });

  return noStoreJson({
    isCorrect: savedCorrect,
    isAssignment: question.isAssignment,
    explanation: question.explanation,
    dailyLimitReached: limitStatus.limitReached,
  });
}
