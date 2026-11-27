import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeServerError } from "@/lib/supabase/admin-auth";
import type { GradeLevel, SubjectCode } from "@/types/database.types";

const VALID_GRADES = new Set<GradeLevel>(["grade_1", "grade_2", "grade_3"]);
const VALID_SUBJECTS = new Set<SubjectCode>(["english", "mathematics"]);

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      childId?: string;
      subjectCode?: SubjectCode;
      workingLevel?: GradeLevel;
    };

    if (
      !body.childId ||
      !body.subjectCode ||
      !VALID_SUBJECTS.has(body.subjectCode) ||
      !body.workingLevel ||
      !VALID_GRADES.has(body.workingLevel)
    ) {
      return NextResponse.json({ error: "Invalid working level input." }, { status: 400 });
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: ownedChild } = await supabase
      .from("children")
      .select("id")
      .eq("id", body.childId)
      .eq("parent_id", user.id)
      .maybeSingle();

    if (!ownedChild) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { error } = await supabase.from("child_subject_levels").upsert(
      {
        child_id: body.childId,
        subject_code: body.subjectCode,
        working_level: body.workingLevel,
        source: "parent",
      },
      { onConflict: "child_id,subject_code" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({
      childId: body.childId,
      subjectCode: body.subjectCode,
      workingLevel: body.workingLevel,
      source: "parent",
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeServerError(err) }, { status: 400 });
  }
}
