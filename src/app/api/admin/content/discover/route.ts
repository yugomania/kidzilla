import { NextResponse, type NextRequest } from "next/server";
import { runDiscoveryJob } from "@/modules/content";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    let lessonIds: string[] | undefined;
    try {
      const body = (await request.json()) as { lessonIds?: string[] };
      if (Array.isArray(body?.lessonIds) && body.lessonIds.length > 0) {
        lessonIds = body.lessonIds;
      }
    } catch {
      // Empty body runs default discovery for lessons without an approved video
    }

    const result = await runDiscoveryJob({
      supabase: auth.supabase,
      lessonIds,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
