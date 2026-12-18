import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_CHILD_COOKIE, createServiceRoleClient } from "@/lib/supabase/admin-auth";
import { fetchLessonBundle, fetchLessonsForChildSubject } from "@/modules/curriculum";
import { CURRENT_CONSENT_VERSION } from "@/modules/identity";
import { checkChildDailyTimeLimit, fetchLessonSessionProgress } from "@/modules/sessions";
import { processTutorHintRequest } from "@/modules/tutor/gateway";
import { ProviderConfigurationError } from "@/modules/tutor/providers";
import type { GradeLevel } from "@/types/database.types";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function reply(body: object, status = 200) {
  return NextResponse.json(body, {status, headers: {"Cache-Control":"no-store"}});
}

export async function POST(request: NextRequest) {
  try {
    if (request.headers.get("origin") !== request.nextUrl.origin) return reply({error:"Invalid request origin."},403);
    const raw = await request.text();
    if (raw.length > 1024) return reply({error:"Invalid request."},400);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return reply({error:"Invalid request."},400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({error:"Invalid request."},400);
    const input = body as Record<string, unknown>;
    if (Object.keys(input).some(key => !["lessonId","mode"].includes(key)) ||
        typeof input.lessonId !== "string" || !uuid.test(input.lessonId) ||
        (input.mode !== "explain_simply" && input.mode !== "example")) return reply({error:"Choose a lesson help button."},400);
    const supabase = await createClient(request);
    const {data:{user}} = await supabase.auth.getUser();
    if (!user) return reply({error:"Please log in again."},401);
    const childId = request.cookies.get(ACTIVE_CHILD_COOKIE)?.value;
    if (!childId || !uuid.test(childId)) return reply({error:"Choose a learner first."},403);
    const {data:child} = await supabase.from("children").select("id,grade_level").eq("id",childId).eq("parent_id",user.id).maybeSingle();
    if (!child) return reply({error:"Choose a learner first."},403);
    const {data:consent} = await supabase.from("consents").select("parent_id").eq("parent_id",user.id).eq("consent_version",CURRENT_CONSENT_VERSION).limit(1).maybeSingle();
    if (!consent) return reply({error:"Parent consent is required."},403);
    const lesson = await fetchLessonBundle(supabase,input.lessonId);
    if (!lesson) return reply({error:"Lesson unavailable."},404);
    const available = await fetchLessonsForChildSubject({supabase,childId,subjectCode:lesson.subjectCode,schoolGrade:child.grade_level as GradeLevel});
    if (!available.topics.some(topic => topic.lessons.some(item => item.id === lesson.id))) return reply({error:"Lesson unavailable for this learner."},403);
    const limit = await checkChildDailyTimeLimit({supabase,childId});
    if (limit.limitReached) return reply({error:"Learning time is finished for today."},403);
    const progress = await fetchLessonSessionProgress(supabase,childId,lesson.id,lesson.practiceQuestions.map(q=>q.id),lesson.assignmentQuestions.map(q=>q.id));
    if (progress.currentStep !== "explained") return reply({error:"Owl help is available during the lesson explanation."},403);
    // Live child traffic remains opt-in; placeholder consent is not sufficient for launch.
    if (process.env.NODE_ENV === "production" && process.env.TUTOR_CHILD_UI_ENABLED !== "true") return reply({error:"AI help is not enabled. Read the lesson explanation above."},503);
    const service = createServiceRoleClient();
    if (!service) return reply({error:"Owl help is unavailable right now."},503);
    const result = await processTutorHintRequest({
      request:{childId,lessonId:lesson.id,mode:input.mode,presetId:input.mode,hintLevel:0},
      lessonContext:{gradeBand:lesson.gradeLevel,subject:lesson.subjectCode,lessonTitle:lesson.title,lessonExplanation:lesson.shortExplanation,objectiveDescriptions:lesson.objectives,currentQuestionText:null},
      serviceSupabase:service,
    });
    return reply({reply:result.reply,source:lesson.title,generated:result.provider!=="stub"&&!result.usedFallback});
  } catch (error) {
    if (error instanceof ProviderConfigurationError) return reply({error:"AI help is not configured. Read the lesson explanation above."},503);
    return reply({error:"Owl help is unavailable right now."},503);
  }
}
