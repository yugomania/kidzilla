import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";
import { batchGenerateDraftQuestions } from "@/modules/assessment";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    let lessonIds: string[] | undefined;
    let questionsPerObjective = 2;
    try {
      const body = (await request.json()) as {
        lessonIds?: string[];
        questionsPerObjective?: number;
      };
      if (Array.isArray(body?.lessonIds) && body.lessonIds.length > 0) {
        lessonIds = body.lessonIds;
      }
      if (typeof body?.questionsPerObjective === "number") {
        questionsPerObjective = body.questionsPerObjective;
      }
    } catch {
      // Empty body generates draft questions across all lessons
    }

    const result = await batchGenerateDraftQuestions({
      supabase: auth.supabase,
      lessonIds,
      questionsPerObjective,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
