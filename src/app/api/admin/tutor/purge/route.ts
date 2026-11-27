import { NextResponse, type NextRequest } from "next/server";
import {
  createServiceRoleClient,
  requireAdminApiClient,
  sanitizeServerError,
} from "@/lib/supabase/admin-auth";
import { purgeExpiredTutorMessageContent } from "@/modules/tutor";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient(request);
  if (!auth.ok) return auth.response;

  const serviceClient = createServiceRoleClient();
  if (!serviceClient) {
    return NextResponse.json(
      { error: "Server service role key is not configured." },
      { status: 500 }
    );
  }

  try {
    const result = await purgeExpiredTutorMessageContent(serviceClient);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 500 });
  }
}
