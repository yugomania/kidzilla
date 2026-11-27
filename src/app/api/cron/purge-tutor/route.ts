import { NextResponse, type NextRequest } from "next/server";
import { requireCronClient, sanitizeServerError } from "@/lib/supabase/admin-auth";
import { purgeExpiredTutorMessageContent } from "@/modules/tutor";

export async function POST(request: NextRequest) {
  const auth = requireCronClient(request);
  if (!auth.ok) return auth.response;

  try {
    const result = await purgeExpiredTutorMessageContent(auth.supabase);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 500 });
  }
}
