import { NextResponse } from "next/server";
import { runRevalidationJob } from "@/modules/content";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function POST() {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    const result = await runRevalidationJob({ supabase: auth.supabase });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
