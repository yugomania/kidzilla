import { NextResponse, type NextRequest } from "next/server";
import {
  approveCandidate,
  rejectCandidate,
  reorderLessonCandidates,
} from "@/modules/content";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      action?: "approve" | "reject" | "reorder";
      candidateId?: string;
      reason?: string;
      lessonId?: string;
      orderedCandidateIds?: string[];
    };

    if (body.action === "approve" && body.candidateId) {
      await approveCandidate({ supabase: auth.supabase, candidateId: body.candidateId });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "reject" && body.candidateId) {
      await rejectCandidate({
        supabase: auth.supabase,
        candidateId: body.candidateId,
        reason: body.reason ?? "Rejected by admin",
      });
      return NextResponse.json({ ok: true });
    }

    if (
      body.action === "reorder" &&
      body.lessonId &&
      Array.isArray(body.orderedCandidateIds)
    ) {
      await reorderLessonCandidates({
        supabase: auth.supabase,
        lessonId: body.lessonId,
        orderedCandidateIds: body.orderedCandidateIds,
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Invalid review action payload." }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
