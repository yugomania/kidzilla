import { NextResponse, type NextRequest } from "next/server";
import { runRevalidationJob } from "@/modules/content";
import { requireSchedulerOrAdminClient, sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function POST(request: NextRequest) {
  const auth = await requireSchedulerOrAdminClient(request);
  if (!auth.ok) return auth.response;

  try {
    const result = await runRevalidationJob({ supabase: auth.supabase });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 500 });
  }
}
