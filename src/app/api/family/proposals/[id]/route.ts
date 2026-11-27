import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeServerError } from "@/lib/supabase/admin-auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as { action?: "accept" | "dismiss" };
    if (body.action !== "accept" && body.action !== "dismiss") {
      return NextResponse.json(
        { error: "Invalid action. Expected 'accept' or 'dismiss'." },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: proposal } = await supabase
      .from("working_level_proposals")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (!proposal) {
      return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
    }

    // Explicit ownership verification in addition to RLS
    const { data: ownedChild } = await supabase
      .from("children")
      .select("id")
      .eq("id", proposal.child_id)
      .eq("parent_id", user.id)
      .maybeSingle();

    if (!ownedChild) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const nowIso = new Date().toISOString();

    if (body.action === "accept") {
      const { error: levelErr } = await supabase.from("child_subject_levels").upsert(
        {
          child_id: proposal.child_id,
          subject_code: proposal.subject_code,
          working_level: proposal.proposed_level,
          source: "assessment",
        },
        { onConflict: "child_id,subject_code" }
      );

      if (levelErr) {
        return NextResponse.json({ error: levelErr.message }, { status: 400 });
      }

      const { error: propErr } = await supabase
        .from("working_level_proposals")
        .update({ status: "accepted", resolved_at: nowIso })
        .eq("id", proposal.id);

      if (propErr) {
        return NextResponse.json({ error: propErr.message }, { status: 400 });
      }

      return NextResponse.json({ status: "accepted", workingLevel: proposal.proposed_level });
    }

    const { error: dismissErr } = await supabase
      .from("working_level_proposals")
      .update({ status: "dismissed", resolved_at: nowIso })
      .eq("id", proposal.id);

    if (dismissErr) {
      return NextResponse.json({ error: dismissErr.message }, { status: 400 });
    }

    return NextResponse.json({ status: "dismissed" });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
