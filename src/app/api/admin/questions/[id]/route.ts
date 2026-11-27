import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";
import { parseTapToMatchPairs, type QuestionStatus, type QuestionType } from "@/modules/assessment";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    const body = (await request.json()) as {
      prompt?: string;
      type?: QuestionType;
      options?: unknown;
      correctAnswer?: string;
      explanation?: string;
      objectiveId?: string | null;
      isAssignment?: boolean;
      status?: QuestionStatus;
      rejectionReason?: string | null;
    };

    const updates: Record<string, unknown> = {};

    if (body.prompt !== undefined) updates.prompt = body.prompt.trim();
    if (body.explanation !== undefined) updates.explanation = body.explanation.trim();
    if (body.objectiveId !== undefined) updates.objective_id = body.objectiveId || null;
    if (body.isAssignment !== undefined) updates.is_assignment = Boolean(body.isAssignment);

    if (body.type !== undefined) {
      updates.type = body.type;
    }

    if (body.options !== undefined) {
      if (body.type === "tap_to_match") {
        const pairs = parseTapToMatchPairs(body.options);
        updates.options = pairs;
        if (body.correctAnswer === undefined) {
          updates.correct_answer = JSON.stringify(pairs);
        }
      } else {
        updates.options = body.options;
      }
    }

    if (body.correctAnswer !== undefined) {
      updates.correct_answer = body.correctAnswer.trim();
    }

    if (body.status !== undefined) {
      if (!["draft", "approved", "rejected"].includes(body.status)) {
        return NextResponse.json({ error: "Invalid question status." }, { status: 400 });
      }
      updates.status = body.status;
      if (body.status === "approved") {
        updates.rejection_reason = null;
      } else if (body.status === "rejected") {
        updates.rejection_reason =
          body.rejectionReason?.trim() || "Rejected by reviewer";
      }
    }

    const { data: updated, error } = await auth.supabase
      .from("questions")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json(
        { error: error?.message ?? "Question update failed." },
        { status: 400 }
      );
    }

    return NextResponse.json({ question: updated });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
