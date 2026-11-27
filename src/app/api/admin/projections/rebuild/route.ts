import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApiClient, sanitizeServerError } from "@/lib/supabase/admin-auth";
import { rebuildAllChildProjections } from "@/modules/analytics";

export async function POST(request: NextRequest) {
  const auth = await requireAdminApiClient();
  if (!auth.ok) return auth.response;

  try {
    let childIds: string[] | undefined;
    try {
      const body = (await request.json()) as { childIds?: string[] };
      if (Array.isArray(body?.childIds) && body.childIds.length > 0) {
        childIds = body.childIds;
      }
    } catch {
      // Empty body rebuilds projections for all children
    }

    const result = await rebuildAllChildProjections({
      supabase: auth.supabase,
      childIds,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 500 });
  }
}
