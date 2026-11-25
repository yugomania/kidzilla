import { NextResponse, type NextRequest } from "next/server";
import { addManualCandidate } from "@/modules/content";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    const body = (await request.json()) as {
      lessonId?: string;
      youtubeInput?: string;
    };

    if (!body?.lessonId || !body?.youtubeInput) {
      return NextResponse.json(
        { error: "lessonId and youtubeInput are required." },
        { status: 400 }
      );
    }

    const result = await addManualCandidate({
      supabase: auth.supabase,
      lessonId: body.lessonId,
      youtubeInput: body.youtubeInput,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
