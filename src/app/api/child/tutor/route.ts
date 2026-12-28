import { isSameOriginMutation } from "@/lib/request-origin";
import { type NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/admin-auth";
import { noStoreJson, requireEligibleChildLesson } from "@/lib/supabase/child-access";
import { LESSON_UUID_REGEX } from "@/modules/curriculum";
import { processTutorHintRequest, ProviderConfigurationError } from "@/modules/tutor";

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

    // Live child traffic remains opt-in; placeholder consent is not sufficient for launch.
    if (
      process.env.NODE_ENV === "production" &&
      process.env.TUTOR_CHILD_UI_ENABLED !== "true"
    ) {
      return noStoreJson(
        { error: "AI help is not enabled. Read the lesson explanation above." },
        503
      );
    }

    const service = createServiceRoleClient();
    if (!service) {
      return noStoreJson({ error: "Owl help is unavailable right now." }, 503);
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
        lessonTitle: auth.lesson.title,
        lessonExplanation: auth.lesson.shortExplanation,
        objectiveDescriptions: auth.lesson.objectives,
        currentQuestionText: null,
      },
      serviceSupabase: service,
    });

    return noStoreJson({
      reply: result.reply,
      source: auth.lesson.title,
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
