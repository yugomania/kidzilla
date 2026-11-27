import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { ACTIVE_CHILD_COOKIE, getActiveChildCookieOptions } from "@/lib/supabase/admin-auth";
import { canAccessChildProfile } from "@/modules/identity";

/**
 * Resolves the active Child Mode profile on the server from the HttpOnly
 * `kidhubby_active_child_id` cookie, so client components never read document.cookie.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient(request);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const activeChildId = request.cookies.get(ACTIVE_CHILD_COOKIE)?.value?.trim();
  if (!activeChildId) {
    return NextResponse.json({ error: "No active child profile selected." }, { status: 404 });
  }

  const { data: childRow } = await supabase
    .from("children")
    .select("*")
    .eq("id", activeChildId)
    .eq("parent_id", user.id)
    .maybeSingle();

  if (!childRow || !canAccessChildProfile({ parentId: childRow.parent_id }, user.id)) {
    const res = NextResponse.json({ error: "Invalid child profile." }, { status: 404 });
    res.cookies.set(ACTIVE_CHILD_COOKIE, "", getActiveChildCookieOptions(0));
    return res;
  }

  return NextResponse.json({ child: childRow });
}
