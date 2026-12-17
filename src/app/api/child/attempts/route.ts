import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_CHILD_COOKIE, createServiceRoleClient } from "@/lib/supabase/admin-auth";
import { evaluateAnswer, type QuestionType } from "@/modules/assessment";
import { updateObjectiveMasteryAndProposeLevel } from "@/modules/assessment/mastery";

export async function POST(request: NextRequest) {
  const client = await createClient(request);
  const { data: { user } } = await client.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const childId = request.cookies.get(ACTIVE_CHILD_COOKIE)?.value;
  if (!childId) return NextResponse.json({ error: "No active child" }, { status: 403 });
  const { data: child } = await client.from("children").select("id").eq("id", childId).eq("parent_id", user.id).maybeSingle();
  if (!child) return NextResponse.json({ error: "Invalid child" }, { status: 403 });
  const body = await request.json().catch(() => null);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!body || typeof body.lessonId !== "string" || !uuid.test(body.lessonId) ||
      typeof body.questionId !== "string" || !uuid.test(body.questionId) ||
      typeof body.givenAnswer !== "string" || !body.givenAnswer.trim() || body.givenAnswer.length > 4096 ||
      typeof body.submissionId !== "string" || !uuid.test(body.submissionId)) {
    return NextResponse.json({ error: "Invalid answer submission" }, { status: 400 });
  }
  const service = createServiceRoleClient();
  if (!service) return NextResponse.json({ error: "Assessment unavailable" }, { status: 503 });
  const { data: question } = await service.from("questions").select("type, correct_answer, explanation, is_assignment").eq("id", body.questionId).eq("lesson_id", body.lessonId).eq("status", "approved").maybeSingle();
  if (!question) return NextResponse.json({ error: "Question unavailable" }, { status: 404 });
  const isCorrect = evaluateAnswer(question.type as QuestionType, body.givenAnswer, question.correct_answer);
  const { data: savedCorrect, error } = await service.rpc("save_verified_attempt", {
    p_child_id: childId,
    p_lesson_id: body.lessonId,
    p_question_id: body.questionId,
    p_submission_id: body.submissionId,
    p_given_answer: body.givenAnswer,
    p_is_correct: isCorrect,
  });
  if (error || typeof savedCorrect !== "boolean") {
    return NextResponse.json({ error: "Could not save answer" }, { status: 500 });
  }
  try {
    await updateObjectiveMasteryAndProposeLevel({ supabase: service, childId, lessonId: body.lessonId, questionId: body.questionId });
  } catch {
    console.error("Assessment mastery refresh failed");
  }
  return NextResponse.json({ isCorrect: savedCorrect, isAssignment: question.is_assignment, explanation: question.explanation });
}
