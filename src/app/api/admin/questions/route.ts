import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";
import { parseTapToMatchPairs, type QuestionType } from "@/modules/assessment";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApiClient(request);
  if (!auth.ok) return auth.response;

  try {
    const [questionsRes, lessonsRes, objectivesRes] = await Promise.all([
      auth.supabase
        .from("questions")
        .select("*")
        .order("created_at", { ascending: false }),
      auth.supabase
        .from("lessons")
        .select("id, title, order_index")
        .order("order_index", { ascending: true }),
      auth.supabase
        .from("objectives")
        .select("id, lesson_id, description, order_index")
        .order("order_index", { ascending: true }),
    ]);

    if (questionsRes.error || lessonsRes.error || objectivesRes.error) {
      return NextResponse.json({ error: "Question queue unavailable. Please try again." },
        { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({
      questions: questionsRes.data ?? [],
      lessons: lessonsRes.data ?? [],
      objectives: objectivesRes.data ?? [],
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      lessonId?: string;
      objectiveId?: string | null;
      type?: QuestionType;
      prompt?: string;
      options?: unknown;
      correctAnswer?: string;
      explanation?: string;
      isAssignment?: boolean;
      status?: "draft" | "approved";
    };

    if (!body.lessonId || !body.prompt?.trim() || !body.explanation?.trim()) {
      return NextResponse.json(
        { error: "Lesson, question prompt, and explanation are required." },
        { status: 400 }
      );
    }

    const qType: QuestionType = body.type ?? "multiple_choice";
    let cleanOptions = body.options;
    let cleanAnswer = String(body.correctAnswer ?? "").trim();

    if (qType === "tap_to_match") {
      const pairs = parseTapToMatchPairs(body.options);
      if (pairs.length < 2) {
        return NextResponse.json(
          { error: "Tap-to-match questions require at least 2 valid pairs." },
          { status: 400 }
        );
      }
      cleanOptions = pairs;
      cleanAnswer = JSON.stringify(pairs);
    } else if (qType === "true_false") {
      cleanOptions = ["True", "False"];
      if (!cleanAnswer) cleanAnswer = "True";
    } else if (qType === "multiple_choice") {
      const list = Array.isArray(body.options)
        ? body.options.map((o) => String(o).trim()).filter(Boolean)
        : [];
      if (list.length < 2) {
        return NextResponse.json(
          { error: "Multiple choice questions require at least 2 options." },
          { status: 400 }
        );
      }
      cleanOptions = list;
    } else {
      cleanOptions = [];
    }

    if (!cleanAnswer) {
      return NextResponse.json({ error: "Correct answer is required." }, { status: 400 });
    }

    const { data: created, error } = await auth.supabase
      .from("questions")
      .insert({
        lesson_id: body.lessonId,
        objective_id: body.objectiveId || null,
        type: qType,
        prompt: body.prompt.trim(),
        options: cleanOptions,
        correct_answer: cleanAnswer,
        explanation: body.explanation.trim(),
        is_assignment: Boolean(body.isAssignment),
        is_sample: false,
        status: body.status === "approved" ? "approved" : "draft",
        generation_source: "manual",
        generation_status: "scored",
        order_index: 1,
      })
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json(
        { error: error?.message ?? "Failed to create question." },
        { status: 400 }
      );
    }

    return NextResponse.json({ question: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
