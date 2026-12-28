import { NextResponse, type NextRequest } from "next/server";
import { requireUnlockedParentClient } from "@/lib/supabase/admin-auth";
import { reauthenticateParent } from "@/lib/supabase/parent-reauth";
import { isSameOriginMutation } from "@/lib/request-origin";
import { MAX_PASSWORD_LENGTH } from "@/modules/identity";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginMutation(request)) {
    return reply({ error: "Invalid request origin." }, 403);
  }

  try {
    const auth = await requireUnlockedParentClient(request);
    if (!auth.ok) return auth.response;

    const { id } = await context.params;
    let body: unknown;
    try { body = await request.json(); } catch { return reply({ error: "Invalid request payload." }, 400); }
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "Invalid request payload." }, 400);
    const { confirmName, password } = body as Record<string, unknown>;
    if (Object.keys(body).length !== 2 || typeof confirmName !== "string" || typeof password !== "string" ||
        !password.length || password.length > MAX_PASSWORD_LENGTH) {
      return reply({ error: "Enter the child's first name and your parent account password." }, 400);
    }
    const supabase = auth.supabase;

    const { data: childRow, error: lookupError } = await supabase
      .from("children")
      .select("id, first_name, parent_id")
      .eq("id", id)
      .eq("parent_id", auth.userId)
      .maybeSingle();

    if (lookupError) return reply({ error: "Unable to find the child profile." }, 503);
    if (!childRow) return reply({ error: "Child profile not found." }, 404);
    if (childRow.parent_id !== auth.userId) return reply({ error: "Forbidden" }, 403);
    if (confirmName.trim() !== childRow.first_name.trim()) {
      return reply({ error: "Typed name does not match the child's first name." }, 400);
    }

    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user?.email || user.id !== auth.userId) return reply({ error: "Please log in again." }, 401);
    const result = await reauthenticateParent({ id: user.id, email: user.email }, password);
    if (result === "invalid") return reply({ error: "That password did not match. No data was deleted." }, 403);
    if (result === "rate_limited") return reply({ error: "Too many attempts. Wait a few minutes and try again." }, 429);
    if (result !== "verified") return reply({ error: "Parent authentication unavailable. No data was deleted." }, 503);

    const { data: deleted, error: deleteErr } = await supabase
      .from("children")
      .delete()
      .eq("id", id)
      .eq("parent_id", auth.userId)
      .eq("first_name", childRow.first_name)
      .select("id")
      .maybeSingle();

    if (deleteErr) return reply({ error: "Unable to delete the child profile." }, 503);
    if (!deleted) return reply({ error: "Child profile changed. Refresh the page and try again." }, 409);
    return reply({ deletedChildId: deleted.id });
  } catch {
    return reply({ error: "Unable to complete the deletion." }, 503);
  }
}
