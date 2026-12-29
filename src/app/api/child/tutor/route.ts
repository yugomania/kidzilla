import { isSameOriginMutation } from "@/lib/request-origin";
import { type NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/admin-auth";
import { noStoreJson, requireEligibleChildLesson } from "@/lib/supabase/child-access";
import { LESSON_UUID_REGEX } from "@/modules/curriculum";
import { processTutorHintRequest, ProviderConfigurationError, loadPublishedTutorGrounding, retrieveReviewedAnswer } from "@/modules/tutor";

export async function POST(request: NextRequest) {
  try {
    if (!isSameOriginMutation(request)) {
      return noStoreJson({ error: "Invalid request origin." }, 403);
    }

    const raw = await request.text();
    if (raw.length > 1024) return noStoreJson({ error: "Invalid request." }, 400);

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return noStoreJson({ error: "Invalid request." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return noStoreJson({ error: "Invalid request." }, 400);
    }

    const input = body as Record<string, unknown>;
    if (
      Object.keys(input).some((key) => !["lessonId", "mode"].includes(key)) ||
      typeof input.lessonId !== "string" ||
      !LESSON_UUID_REGEX.test(input.lessonId) ||
      (input.mode !== "explain_simply" && input.mode !== "example")
    ) {
      return noStoreJson({ error: "Choose a lesson help button." }, 400);
    }

    const auth = await requireEligibleChildLesson({
      request,
      lessonId: input.lessonId,
      allowActiveInProgressUnderDailyLimit: false,
    });
    if (!auth.ok) return auth.response;

    if (auth.sessionProgress.currentStep !== "explained") {
      return noStoreJson(
        { error: "Owl help is available during the lesson explanation." },
        403
      );
    }

    // Reviewed-bank mode never falls through to a provider, including on
    // missing, revoked, stale, invalid or unavailable answers.
    if(process.env.TUTOR_REVIEWED_BANK_ENABLED==="true"){
      const service=createServiceRoleClient();
      if(!service)return noStoreJson({error:"Owl help is unavailable right now."},503);
      const source=await loadPublishedTutorGrounding({supabase:service,lessonId:auth.lesson.id,topicId:auth.lesson.topicId,mode:input.mode});
      const reply=source&&await retrieveReviewedAnswer({supabase:service,lessonId:auth.lesson.id,mode:input.mode,source});
      if(!reply)return noStoreJson({error:"No reviewed Owl answer is available. Read the lesson explanation above."},503);
      return noStoreJson({reply,source:auth.lesson.title,grounded:true,generated:false,reviewed:true});
    }

    // The learner route is offline-only. Production can serve the reviewed
    // bank above, never live model output, even when legacy opt-ins are set.
    // In dev/test allow only the deterministic stub, not a configured model.
    const devOrTest = process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test";
    const configuredProvider = process.env.TUTOR_PROVIDER?.trim().toLowerCase() || "stub";
    if (!devOrTest || configuredProvider !== "stub") {
      return noStoreJson(
        { error: "AI help is not enabled. Read the lesson explanation above." },
        503
      );
    }

    const service = createServiceRoleClient();
    if (!service) {
      return noStoreJson({ error: "Owl help is unavailable right now." }, 503);
    }

    const ragEnabled=process.env.TUTOR_RAG_ENABLED==="true";
    const retrieved=ragEnabled?await loadPublishedTutorGrounding({
      supabase:service,lessonId:auth.lesson.id,topicId:auth.lesson.topicId,mode:input.mode,
    }):null;
    if(ragEnabled&&!retrieved) {
      return noStoreJson({error:"Owl help has no reviewed source for this lesson. Read the lesson explanation above."},503);
    }

    const result = await processTutorHintRequest({
      request: {
        childId: auth.child.id,
        lessonId: auth.lesson.id,
        mode: input.mode,
        presetId: input.mode,
        hintLevel: 0,
      },
      lessonContext: {
        gradeBand: auth.lesson.gradeLevel,
        subject: auth.lesson.subjectCode,
        lessonTitle: retrieved?.title ?? auth.lesson.title,
        lessonExplanation: retrieved?.explanation ?? auth.lesson.shortExplanation,
        objectiveDescriptions: retrieved?.objectives ?? auth.lesson.objectives,
        ...(retrieved?{grounding:retrieved.grounding}:{}),
        currentQuestionText: null,
      },
      serviceSupabase: service,
      providerOverride: "stub",
      fetchImpl: async () => { throw new Error("Network disabled for learner tutor."); },
    });

    return noStoreJson({
      reply: result.reply,
      source: auth.lesson.title,
      grounded: Boolean(retrieved),
      generated: result.provider !== "stub" && !result.usedFallback,
    });
  } catch (error) {
    if (error instanceof ProviderConfigurationError) {
      return noStoreJson(
        { error: "AI help is not configured. Read the lesson explanation above." },
        503
      );
    }
    return noStoreJson({ error: "Owl help is unavailable right now." }, 503);
  }
}
