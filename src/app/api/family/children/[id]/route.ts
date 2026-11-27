import { NextResponse, type NextRequest } from "next/server";
import {
  ACTIVE_CHILD_COOKIE,
  getActiveChildCookieOptions,
  requireUnlockedParentClient,
  sanitizeServerError,
} from "@/lib/supabase/admin-auth";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireUnlockedParentClient(request);
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    const body = (await request.json()) as { confirmName?: string };
    const confirmName = String(body?.confirmName ?? "").trim();

    const supabase = auth.supabase;
    const user = { id: auth.userId };

    const { data: childRow } = await supabase
      .from("children")
      .select("id, first_name, parent_id")
      .eq("id", id)
      .maybeSingle();

    if (!childRow) {
      return NextResponse.json({ error: "Child profile not found." }, { status: 404 });
    }

    if (childRow.parent_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (confirmName !== String(childRow.first_name).trim()) {
      return NextResponse.json(
        { error: "Typed name does not match the child's first name." },
        { status: 400 }
      );
    }

    const { error: deleteErr } = await supabase
      .from("children")
      .delete()
      .eq("id", id)
      .eq("parent_id", user.id);

    if (deleteErr) {
      return NextResponse.json({ error: deleteErr.message }, { status: 400 });
    }

    const response = NextResponse.json({ deletedChildId: id });
    if (request.cookies.get(ACTIVE_CHILD_COOKIE)?.value === id) {
      response.cookies.set(ACTIVE_CHILD_COOKIE, "", getActiveChildCookieOptions(0));
    }
    return response;
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
